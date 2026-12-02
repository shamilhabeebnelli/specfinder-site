#!/usr/bin/env python3
"""Tier 3 photo collection from brands' own sites (og:image on the brand's own image host).
Resumable state in STATE json: {"ok":{id:url},"miss":{id:1}}. Misses only on 404/410 or when the page has no
og:image on the expected host. Other errors are retried on the next run. Polite: 2 workers per host, 0.7 s apart.
Usage: python3 tools/fetch_photos3.py REPO_DIR STATE_JSON [seconds budget]"""
import json, glob, sys, time, threading, urllib.request, urllib.error, re, os, html as H
repo, state_path = sys.argv[1], sys.argv[2]
budget = float(sys.argv[3]) if len(sys.argv) > 3 else 95
RULES = {  # host -> expected substring of the image URL
    'www.bajajelectricals.com': 'bajajelectricals.com/cdn/shop', 'orientelectric.com': 'orientelectric.com/cdn/shop',
    'www.inalsaappliances.com': 'inalsaappliances.com/cdn/shop', 'atomberg.com': 'atomberg.com/cdn/shop',
    'shop.vidiem.in': 'vidiem.in/cdn/shop', 'faberindia.com': 'faberindia.com/cdn/shop',
    'voltas.com': 'voltas.com/cdn/shop', 'www.domesticappliances.philips.co.in': 'philips.co.in/cdn/shop',
    'havells.com': 'havells.com/media/catalog/product',
}
OG = re.compile(r'property="og:image"\s+content="([^"]+)"'); OG2 = re.compile(r'content="([^"]+)"\s+property="og:image"')
st = json.load(open(state_path)) if os.path.exists(state_path) else {'ok': {}, 'miss': {}}
have = set()
for f in glob.glob(repo + '/data/pu-*.json'): have |= set(json.load(open(f)))
oldmiss = json.load(open(repo + '/data/photo-miss.json'))
ph = json.load(open(repo + '/data/photos.json'))
work = {h: [] for h in RULES}
for f in glob.glob(repo + '/data/brand/*.json'):
    for r in json.load(open(f)).get('records', []):
        s = r.get('source') or ''
        m = re.match(r'https?://([^/]+)', s if isinstance(s, str) else '')
        i = r['id']
        if r.get('photo') or r.get('image') or r.get('model') in ph or not m or m.group(1) not in RULES: continue
        if i in have or i in oldmiss or i in st['ok'] or i in st['miss']: continue
        work[m.group(1)].append((i, s))
t0 = time.time(); lock = threading.Lock()
def run(h, k):
    want = RULES[h]
    for rid, u in work[h][k::2]:
        if time.time() - t0 > budget: return
        try:
            req = urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 SpecFinder-photo-index/1.0 (+https://specfinder.denelli.in)'})
            page = urllib.request.urlopen(req, timeout=15).read().decode('utf-8', 'ignore')
            m = OG.search(page) or OG2.search(page); img = H.unescape(m.group(1)).strip() if m else None
            if img and img.startswith('//'): img = 'https:' + img
            if img and img.startswith('http://'): img = 'https://' + img[7:]
            with lock:
                if img and want in img: st['ok'][rid] = img
                else: st['miss'][rid] = 1
        except urllib.error.HTTPError as e:
            if e.code in (404, 410):
                with lock: st['miss'][rid] = 1
        except Exception: pass
        time.sleep(0.7)
th = [threading.Thread(target=run, args=(h, k)) for h in RULES for k in (0, 1)]
[t.start() for t in th]; [t.join() for t in th]
json.dump(st, open(state_path, 'w'))
print('ok', len(st['ok']), 'miss', len(st['miss']), 'remaining', sum(len(v) for v in work.values()) - len(st['ok']) - len(st['miss']) + 0)
