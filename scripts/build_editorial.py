#!/usr/bin/env python3
"""Build website pages and discovery metadata for Claude-authored DR notes.

Canonical source: content/notes/<slug>.md
Generated outputs: site/notes/<slug>/index.html, site/blog.html,
site/feed.xml and site/sitemap.xml.
No newsletter, social, or paid-channel delivery happens here.
"""
from __future__ import annotations

import datetime as dt
import html
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_note  # noqa: E402


def render_note(slug: str) -> dict[str, str]:
    source = ROOT / "content" / "notes" / f"{slug}.md"
    if not source.is_file():
        raise FileNotFoundError(f"Unknown note: {source.relative_to(ROOT)}")
    meta, paragraphs = build_note.parse(str(source))
    output = ROOT / "site" / "notes" / slug
    output.mkdir(parents=True, exist_ok=True)

    generated = build_note.page(slug, meta, paragraphs)
    # Social-card generation is a separate step. Use the verified site-wide
    # Open Graph image until a dedicated card asset exists.
    generated = generated.replace(
        f"https://www.digital-renaissance.tech/notes/{slug}/pin.jpg",
        "https://www.digital-renaissance.tech/og-image.jpg",
    )

    destination = output / "index.html"
    if destination.exists():
        # Keep the existing page's art direction, hero image and bespoke CTAs.
        # Refresh only its canonical article body and editorial metadata.
        current = destination.read_text(encoding="utf-8")
        new_article = re.search(r"<article\b[^>]*>[\s\S]*?</article>", generated)
        old_article = re.search(r"<article\b[^>]*>[\s\S]*?</article>", current)
        if not new_article or not old_article:
            raise RuntimeError(f"{destination.relative_to(ROOT)}: cannot safely locate article body")
        current = current[:old_article.start()] + new_article.group(0) + current[old_article.end():]

        current = re.sub(r'\n<section class="next related">[\s\S]*?</section>', "", current)
        current = current.replace("</article>", "</article>\n" + build_note.related(slug), 1)

        title = html.escape(meta["title"], quote=True)
        description = html.escape(meta["description"], quote=True)
        deck = html.escape(meta["deck"])
        kicker = html.escape(meta["kicker"])
        published = dt.date.fromisoformat(meta["date"])
        body_words = len(" ".join(p for p in paragraphs if not p.startswith("## ")).split())
        read_time = max(1, round(body_words / 230))
        meta_line = f"Eoin McGee · {published.strftime('%-d %B %Y')} · {read_time} min read"

        def replace_once(pattern: str, replacement: str, value: str) -> str:
            updated, count = re.subn(pattern, replacement, value, count=1, flags=re.S)
            if count != 1:
                raise RuntimeError(f"{destination.relative_to(ROOT)}: expected one match for {pattern}")
            return updated

        current = replace_once(r"<title>.*?</title>", f"<title>{title} | The Digital Renaissance</title>", current)
        current = replace_once(r'(<meta name="description" content=")[^"]*(">)', rf"\g<1>{description}\g<2>", current)
        current = replace_once(r'(<meta property="og:title" content=")[^"]*(">)', rf"\g<1>{title}\g<2>", current)
        current = replace_once(r'(<meta property="og:description" content=")[^"]*(">)', rf"\g<1>{description}\g<2>", current)
        current = replace_once(r'<div class="kicker">.*?</div>', f'<div class="kicker">{kicker}</div>', current)
        current = replace_once(r"<h1>.*?</h1>", f"<h1>{title}</h1>", current)
        current = replace_once(r'<p class="deck">.*?</p>', f'<p class="deck">{deck}</p>', current)
        current = replace_once(r'<div class="meta">.*?</div>', f'<div class="meta">{html.escape(meta_line)}</div>', current)

        schema_match = re.search(r'(<script type="application/ld\+json">)([\s\S]*?)(</script>)', current)
        if schema_match:
            schema = json.loads(schema_match.group(2))
            if isinstance(schema, dict):
                schema["headline"] = meta["title"]
                schema["description"] = meta["description"]
                schema["datePublished"] = meta["date"]
                schema["mainEntityOfPage"] = f"https://www.digital-renaissance.tech/notes/{slug}/"
                replacement = schema_match.group(1) + json.dumps(schema, ensure_ascii=False) + schema_match.group(3)
                current = current[:schema_match.start()] + replacement + current[schema_match.end():]
        destination.write_text(current, encoding="utf-8")
    else:
        destination.write_text(generated, encoding="utf-8")
    return meta


def blog_card(slug: str, meta: dict[str, str]) -> str:
    title = html.escape(meta["title"])
    deck = html.escape(meta["deck"])
    tag = html.escape(meta["kicker"].split("·", 1)[0].strip())
    date = dt.date.fromisoformat(meta["date"]).strftime("%B %Y")
    return f'''<article class="post" id="{html.escape(slug)}">
      <div class="post-meta"><span class="post-date">{date}</span><span class="post-tag">{tag}</span></div>
      <h2 class="post-title"><a href="/notes/{html.escape(slug)}/">{title}</a></h2>
      <div class="post-excerpt"><p>{deck}</p></div>
      <a class="post-read" href="/notes/{html.escape(slug)}/">Read the full note →</a>
    </article>
'''


def update_blog(notes: dict[str, dict[str, str]]) -> None:
    path = ROOT / "site" / "blog.html"
    content = path.read_text(encoding="utf-8")
    sidebar_marker = "<!-- SIDEBAR -->"
    sidebar_at = content.find(sidebar_marker)
    posts_at = content.find('<div class="posts">')
    if sidebar_at < 0 or posts_at < 0:
        raise RuntimeError("site/blog.html is missing its posts/sidebar structure")
    posts_close = content.rfind("</div>", posts_at, sidebar_at)
    if posts_close < 0:
        raise RuntimeError("Could not locate the end of the blog posts container")

    posts_html = content[posts_at:posts_close]
    missing_cards = []
    for slug, meta in sorted(notes.items(), key=lambda item: item[1]["date"], reverse=True):
        if f'href="/notes/{slug}/"' not in posts_html:
            missing_cards.append(blog_card(slug, meta))
    if missing_cards:
        insert_at = posts_at + len('<div class="posts">')
        content = content[:insert_at] + "\n" + "".join(missing_cards) + content[insert_at:]

    schema_match = re.search(
        r'(<script type="application/ld\+json">)([\s\S]*?)(</script>)', content
    )
    if schema_match:
        schema = json.loads(schema_match.group(2))
        if isinstance(schema, dict) and schema.get("@type") == "Blog":
            entries = schema.setdefault("blogPost", [])
            known = {entry.get("url") for entry in entries if isinstance(entry, dict)}
            for slug, meta in notes.items():
                url = f"https://www.digital-renaissance.tech/notes/{slug}/"
                if url not in known:
                    entries.append({"@type": "BlogPosting", "headline": meta["title"], "url": url})
            replacement = (
                schema_match.group(1)
                + json.dumps(schema, ensure_ascii=False, separators=(",", ":"))
                + schema_match.group(3)
            )
            content = content[:schema_match.start()] + replacement + content[schema_match.end():]

    path.write_text(content, encoding="utf-8")


def main() -> None:
    slugs = [arg for arg in sys.argv[1:] if arg and not arg.startswith("-")]
    if not slugs:
        slugs = [p.stem for p in sorted((ROOT / "content" / "notes").glob("*.md"))]
    rendered = {}
    for slug in slugs:
        rendered[slug] = render_note(slug)
        print(f"Built /notes/{slug}/")
    update_blog(rendered)
    subprocess.run(["node", str(ROOT / "scripts" / "build-feed.js")], cwd=ROOT, check=True)
    print(f"Updated blog index and RSS/sitemap for {len(rendered)} note(s).")


if __name__ == "__main__":
    main()
