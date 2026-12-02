#!/usr/bin/env python3
"""Collect real product photo URLs for SpecFinder records from the brands' own (non-Shopify) sites.
For each record whose `source` page is reachable, fetch the page and take the product image:
og:image for most brands, the cms.polycab.com media <img> for Polycab. Full URLs are stored
(browse.js prefixes only non-absolute values with the Shopify CDN). An image counts only when
it lives on the brand's expected image host. Misses go to data/photo-miss.json.
Resumable, polite (two workers per host, one request every 0.7 s). Never invents an image.
Usage: python3 tools/fetch_photos2.py [seconds budget]"""
import json, glob, sys, time, threading, urllib.request, urllib.error, re, os
# host -> (extractor, allowed image substring)
RULES = {
    'www.haier.com': ('og', 'image.haier.com'),
    'www.samsung.com': ('og', 'images.samsung.com'),
    'www.bosch-home.in': ('og', 'bsh-group.com'),
    'www.ifbappliances.com': ('og', 'ifbdm.ifbappliances.com'),
    'www.maharajawhiteline.com': ('og', 'maharajawhiteline.com'),
    'sujataappliances.com': ('og', 'sujataappliances.com'),
    'www.vguard.in': ('og', 'vguard.in/uploads/product'),
    'polycab.com': ('polycab', 'cms.polycab.com'),
}
OG = re.compile(r'property="og:image"\s+content="([^"]+)"')
OG2 = re.compile(r'content="([^"]+)"\s+property="og:image"')
CMS = re.compile(r'src="(https://cms\.polycab\.com/media/[^"]+)"')
budget = float(sys.argv[1]) if len(sys.argv) > 1 else 100
done = {}
for f in glob.glob('data/pu-*.json'): done.update(json.load(open(f)))
miss = json.load(open('data/photo-miss.json')) if os.path.exists('data/photo-miss.json') else {}
work = {h: [] for h in RULES}
for f in glob.glob('data/brand/*.json'):
    for r in json.load(open(f)).get('records', []):
        s = r.get('source') or ''
        m = re.match(r'https?://([^/]+)', s if isinstance(s, str) else '')
        if m and m.group(1) in RULES and r['id'] not in done and r['id'] not in miss:
            work[m.group(1)].append((r['id'], s))
t0 = time.time(); lock = threading.Lock(); cnt = [0, 0]
def extract(kind, html):
    if kind == 'polycab':
        m = CMS.search(html)
        return m.group(1) if m else None
    m = OG.search(html) or OG2.search(html)
    if not m: return None
    u = m.group(1).strip()
    if u.startswith('//'): u = 'https:' + u
    return u or None
def run(h, k=0):
    kind, want = RULES[h]
    for rid, u in work[h][k::2]:
        if time.time() - t0 > budget: return
        try:
            req = urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 SpecFinder-photo-index/1.0 (+https://specfinder.denelli.in)'})
            html = urllib.request.urlopen(req, timeout=15).read().decode('utf-8', 'ignore')
            img = extract(kind, html)
            with lock:
                if img and img.startswith('https://') and want in img:
                    done[rid] = img; cnt[0] += 1
                else: miss[rid] = 1; cnt[1] += 1
        except urllib.error.HTTPError as e:
            if e.code in (404, 410):
                with lock: miss[rid] = 1; cnt[1] += 1
        except Exception: pass
        time.sleep(0.7)
th = [threading.Thread(target=run, args=(h, k)) for h in RULES for k in (0, 1)]
[t.start() for t in th]; [t.join() for t in th]
sh = [{} for _ in range(16)]
for k, v in done.items(): sh[sum(map(ord, k)) % 16][k] = v
for i, s in enumerate(sh): json.dump(s, open('data/pu-%d.json' % i, 'w'), separators=(',', ':'))
json.dump(miss, open('data/photo-miss.json', 'w'), separators=(',', ':'))
print('added', cnt[0], 'missing', cnt[1], 'total photos', len(done), 'remaining', sum(len(v) for v in work.values()) - cnt[0] - cnt[1])
