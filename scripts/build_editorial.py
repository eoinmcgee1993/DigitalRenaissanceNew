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


def note_meta(path: Path) -> dict[str, str]:
    raw = path.read_text(encoding="utf-8")
    match = re.match(r"^---\r?\n([\s\S]*?)\r?\n---\r?\n", raw)
    if not match:
        raise ValueError(f"{path.relative_to(ROOT)}: missing YAML front matter")
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            meta[key.strip()] = value.strip().strip('"').strip("'")
    required = ("title", "kicker", "deck", "description", "date", "hook")
    missing = [key for key in required if not meta.get(key)]
    if missing:
        raise ValueError(f"{path.relative_to(ROOT)}: missing fields: {', '.join(missing)}")
    dt.date.fromisoformat(meta["date"])
    return meta


def render_note(slug: str) -> dict[str, str]:
    source = ROOT / "content" / "notes" / f"{slug}.md"
    if not source.is_file():
        raise FileNotFoundError(f"Unknown note: {source.relative_to(ROOT)}")
    meta, paragraphs = build_note.parse(str(source))
    output = ROOT / "site" / "notes" / slug
    output.mkdir(parents=True, exist_ok=True)
    page = build_note.page(slug, meta, paragraphs)
    # The renderer's social-card images are an optional, separate production step.
    # Until those assets exist, use the repository's verified site-wide OG image.
    page = page.replace(
        f"https://www.digital-renaissance.tech/notes/{slug}/pin.jpg",
        "https://www.digital-renaissance.tech/og-image.jpg",
    )
    (output / "index.html").write_text(page, encoding="utf-8")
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
        try:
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
        except (json.JSONDecodeError, TypeError):
            raise RuntimeError("The Blog JSON-LD block is invalid; refusing to overwrite it")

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
