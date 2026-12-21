#!/usr/bin/env python3
"""Build a Digital Renaissance note from content/notes/<slug>.md.

Writes:
  site/notes/<slug>/index.html  the styled page, with email capture and upsells
  site/notes/<slug>/pin.jpg     1000x1500 Pinterest image
  site/notes/<slug>/story.jpg   1080x1920 TikTok / Reels / Stories image

Usage: python3 scripts/build_note.py <slug> [--no-images]
Source front matter: title, kicker, deck, description, date (YYYY-MM-DD), hook.
Body: plain paragraphs separated by blank lines; **bold** allowed; a block
starting with '## ' becomes an <h2> subheading.
"""
import html, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://www.digital-renaissance.tech'
STORE = 'https://digitalrena1ssance.gumroad.com/l/'

FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com">'
         '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
         '<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400'
         '&family=DM+Sans:wght@300;400;500&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">')

CSS = """
:root{--black:#080808;--card:#141414;--gold:#C9A84C;--gold-l:#E8C76A;--white:#F0F0F0;--muted:rgba(240,240,240,.62);--line:rgba(201,168,76,.16)}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--black);color:var(--white);font-family:"DM Sans",sans-serif;line-height:1.75}
a{color:var(--gold-l)}
nav{position:sticky;top:0;z-index:10;display:flex;justify-content:space-between;align-items:center;padding:0 28px;height:58px;background:rgba(8,8,8,.96);border-bottom:1px solid var(--line)}
.logo{font-family:"Cormorant Garamond",serif;font-weight:700;letter-spacing:5px;color:var(--gold);text-decoration:none;font-size:16px}.logo span{color:var(--white);font-weight:400}
.nav-r{display:flex;gap:22px;align-items:center}.nav-r a{font-family:"Space Mono",monospace;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:var(--muted);text-decoration:none}
.nav-r a.cta{background:var(--gold);color:var(--black);padding:8px 14px;font-weight:700}
main{max-width:760px;margin:auto;padding:56px 24px 90px}
.kicker{font-family:"Space Mono",monospace;font-size:10px;letter-spacing:3px;text-transform:uppercase;color:var(--gold);margin-bottom:18px}
h1{font-family:"Cormorant Garamond",serif;font-weight:700;font-size:clamp(40px,7vw,68px);line-height:1;margin:0 0 18px;letter-spacing:-1px}
.deck{font-family:"Cormorant Garamond",serif;font-style:italic;font-size:23px;line-height:1.4;color:var(--gold-l);margin:0 0 14px}
.meta{font-family:"Space Mono",monospace;font-size:10px;letter-spacing:2px;color:#777;text-transform:uppercase;border-bottom:1px solid var(--line);padding-bottom:26px;margin-bottom:40px}
article h2{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:32px;line-height:1.15;color:var(--gold-l);margin:46px 0 16px}
article p{font-size:18.5px;margin:0 0 22px;color:rgba(240,240,240,.86)}article strong{color:#fff}
.capture{margin:56px 0 28px;border:1px solid rgba(201,168,76,.35);background:linear-gradient(180deg,rgba(201,168,76,.08),rgba(201,168,76,.02));padding:30px}
.capture h3,.next h3{font-family:"Cormorant Garamond",serif;font-size:28px;margin:0 0 8px;font-weight:600}
.capture p{margin:0 0 18px;color:var(--muted);font-size:15px}
.btn{display:inline-block;background:var(--gold);color:var(--black);font-family:"Space Mono",monospace;font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:700;padding:14px 22px;text-decoration:none}
.btn:hover{background:var(--gold-l)}
.next{margin-top:34px}.next>p{color:var(--muted);font-size:15px;margin:0 0 16px}
.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
.prod{display:block;background:var(--card);border:1px solid var(--line);padding:16px 18px;text-decoration:none;color:var(--white)}
.prod:hover{border-color:var(--gold)}
.prod b{display:block;font-family:"Cormorant Garamond",serif;font-size:20px}.prod span{font-size:13px;color:var(--muted)}
.prod i{float:right;font-style:normal;font-family:"Cormorant Garamond",serif;color:var(--gold);font-size:22px}
.audit{margin-top:28px;padding:22px;border-left:2px solid var(--gold);background:var(--card);font-size:15px;color:var(--muted)}
.audit a{font-weight:500}
footer{border-top:1px solid var(--line);margin-top:56px;padding-top:20px;font-family:"Space Mono",monospace;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#666}
@media(max-width:640px){.grid{grid-template-columns:1fr}.nav-r a:not(.cta){display:none}main{padding-top:36px}}
"""

PRODUCTS = [
    ('Starter Pack', '$7', 'Your first online income system', 'starter-pack'),
    ('The Finisher Protocol', '$9', 'Finish what you start', 'TheFinisherProtocol'),
    ('Creator Kit', '$17', 'Ten complete creator systems', 'CreatorKit'),
    ('Empire Kit', '$47', 'Every system, mapped and ready', 'DigitalRenaissanceEmpireKit'),
]


def parse(path):
    raw = open(path, encoding='utf-8').read()
    m = re.match(r'---\n(.*?)\n---\n(.*)', raw, re.S)
    if not m:
        sys.exit(f'{path}: missing front matter')
    meta = {}
    for line in m.group(1).splitlines():
        if ':' in line:
            k, v = line.split(':', 1)
            meta[k.strip()] = v.strip()
    for key in ('title', 'kicker', 'deck', 'description', 'date', 'hook'):
        if not meta.get(key):
            sys.exit(f'{path}: front matter needs "{key}"')
    paras = [p.strip() for p in re.split(r'\n\s*\n', m.group(2)) if p.strip()]
    return meta, paras


def inline(text):
    t = html.escape(text, quote=False)
    return re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', t)


def page(slug, meta, paras):
    url = f'{SITE}/notes/{slug}/'
    e = lambda s: html.escape(s, quote=True)
    import datetime
    nice = datetime.date.fromisoformat(meta['date']).strftime('%-d %B %Y')
    utm = f'?utm_source=dr-note&utm_campaign={slug}'
    prods = ''.join(
        f'<a class="prod" href="{STORE}{u}{utm}" target="_blank" rel="noopener"><i>{p}</i><b>{n}</b><span>{d}</span></a>'
        for n, p, d, u in PRODUCTS)
    words = len(' '.join(p for p in paras if not p.startswith('## ')).split())
    ld = json.dumps({"@context": "https://schema.org", "@type": "Article", "headline": meta['title'],
                     "description": meta['description'], "datePublished": meta['date'],
                     "author": {"@type": "Person", "name": "Eoin McGee"},
                     "publisher": {"@type": "Organization", "name": "The Digital Renaissance"},
                     "image": url + 'pin.jpg', "mainEntityOfPage": url})
    body = ''.join(f'<h2>{inline(p[3:].strip())}</h2>' if p.startswith('## ') else f'<p>{inline(p)}</p>'
                   for p in paras)
    return f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(meta['title'])} | The Digital Renaissance</title>
<meta name="description" content="{e(meta['description'])}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="article"><meta property="og:url" content="{url}">
<meta property="og:title" content="{e(meta['title'])}"><meta property="og:description" content="{e(meta['description'])}">
<meta property="og:image" content="{url}pin.jpg">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="{url}pin.jpg">
<meta name="theme-color" content="#080808">
<script type="application/ld+json">{ld}</script>
{FONTS}<style>{CSS}</style><link rel="stylesheet" href="/assets/dr-noir.css"></head>
<body>
<nav><a class="logo" href="/">DIGITAL <span>RENAISSANCE</span></a><div class="nav-r"><a href="/blog">Notes</a><a href="/products">Products</a><a class="cta" href="/#audit">Free Audit</a></div></nav>
<main>
<div class="kicker">{e(meta['kicker'])}</div>
<h1>{e(meta['title'])}</h1>
<p class="deck">{e(meta['deck'])}</p>
<div class="meta">Eoin McGee · {nice} · {max(1, round(words / 230))} min read</div>
<article>{body}</article>
<section class="capture" id="free">
<h3>Get the free 10 Minute Problem Finder</h3>
<p>One page that turns a frustration you keep hitting into a product idea you can test this week. Free, sent straight to your inbox.</p>
<a class="btn" href="{STORE}yorwpz{utm}" target="_blank" rel="noopener">Send it to me free →</a>
</section>
<section class="next">
<h3>Go further</h3>
<p>The systems behind these notes, ready to use today.</p>
<div class="grid">{prods}</div>
<div class="audit">Running a business and want this applied to yours? <a href="/#audit">Claim a free business audit</a>: a ranked list of fixes within 48 hours.</div>
</section>
<footer>The Digital Renaissance · Build systems. Cut noise. Make money.</footer>
</main></body></html>
'''


def card_html(meta, w, h, title_px):
    return f'''<!DOCTYPE html><html><head><meta charset="utf-8">{FONTS}<style>
*{{margin:0;box-sizing:border-box}}body{{width:{w}px;height:{h}px;background:#080808;color:#F0F0F0;font-family:"DM Sans",sans-serif;position:relative;overflow:hidden}}
.glow{{position:absolute;inset:0;background:radial-gradient(ellipse at 70% 20%,rgba(201,168,76,.18),transparent 60%)}}
.frame{{position:absolute;inset:{int(w*.05)}px;border:1px solid rgba(201,168,76,.4)}}
.in{{position:absolute;left:{int(w*.11)}px;right:{int(w*.11)}px;top:{int(h*.12)}px;bottom:{int(h*.1)}px;display:flex;flex-direction:column}}
.brand{{font-family:"Cormorant Garamond",serif;font-weight:700;letter-spacing:8px;color:#C9A84C;font-size:{int(w*.03)}px}}.brand span{{color:#F0F0F0;font-weight:400}}
.kick{{margin-top:{int(h*.08)}px;font-family:"Space Mono",monospace;letter-spacing:4px;text-transform:uppercase;color:#C9A84C;font-size:{int(w*.022)}px}}
h1{{margin-top:{int(h*.025)}px;font-family:"Cormorant Garamond",serif;font-weight:700;font-size:{title_px}px;line-height:1.02;letter-spacing:-1px}}
.rule{{width:{int(w*.12)}px;height:2px;background:#C9A84C;margin:{int(h*.035)}px 0}}
.hook{{font-family:"Cormorant Garamond",serif;font-style:italic;color:#E8C76A;font-size:{int(w*.05)}px;line-height:1.3}}
.foot{{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;font-family:"Space Mono",monospace;letter-spacing:3px;text-transform:uppercase;font-size:{int(w*.02)}px;color:rgba(240,240,240,.6)}}
.cta{{background:#C9A84C;color:#080808;padding:{int(w*.018)}px {int(w*.03)}px;font-weight:700}}
</style></head><body><div class="glow"></div><div class="frame"></div><div class="in">
<div class="brand">DIGITAL <span>RENAISSANCE</span></div>
<div class="kick">{html.escape(meta['kicker'])}</div>
<h1>{html.escape(meta['title'])}</h1><div class="rule"></div>
<div class="hook">{html.escape(meta['hook'])}</div>
<div class="foot"><span>digital-renaissance.tech</span><span class="cta">Read the note</span></div>
</div></body></html>'''


def images(slug, meta, outdir):
    from playwright.sync_api import sync_playwright
    n = len(meta['title'])
    with sync_playwright() as p:
        b = p.chromium.launch()
        for name, w, h, base in (('pin', 1000, 1500, 96), ('story', 1080, 1920, 108)):
            size = base if n < 40 else int(base * 40 / n) + 8
            pg = b.new_page(viewport={'width': w, 'height': h})
            pg.set_content(card_html(meta, w, h, size), wait_until='networkidle')
            pg.wait_for_timeout(500)
            pg.screenshot(path=os.path.join(outdir, f'{name}.jpg'), type='jpeg', quality=88)
            pg.close()
        b.close()


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    slug = sys.argv[1]
    meta, paras = parse(os.path.join(ROOT, 'content', 'notes', f'{slug}.md'))
    out = os.path.join(ROOT, 'site', 'notes', slug)
    os.makedirs(out, exist_ok=True)
    text = page(slug, meta, paras)
    bad = [c for c in ('—', '–') if c in text]
    if bad or re.search(r'\bAI\b', text):
        sys.exit('Refusing to build: em/en dash or the word AI found in the note.')
    with open(os.path.join(out, 'index.html'), 'w', encoding='utf-8') as fh:
        fh.write(text)
    if '--no-images' not in sys.argv:
        images(slug, meta, out)
    print(f'built {SITE}/notes/{slug}/')


if __name__ == '__main__':
    main()
