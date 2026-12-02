#!/usr/bin/env python3
"""Collect real product photo URLs for SpecFinder records from the brand's own Shopify store.
For each record whose `source` is a Shopify product page, read <source>.json (public product JSON) and take its first image.
Output: data/pu-0..15.json shards ({record id: image path under https://cdn.shopify.com/s/files/1/}); shard = sum(ord(c) of id) % 16.
Misses are kept in data/photo-miss.json. Resumable, polite (two workers per host, each one request every 0.7 s). Never invents an image.
Usage: python3 tools/fetch_photos.py [seconds budget]"""
import json, glob, sys, time, threading, urllib.request, urllib.error, re, os
HOSTS = {'myborosil.com', 'www.wonderchef.com', 'www.shop.preethi.in', 'glenindia.com', 'www.crompton.co.in'}
PRE = 'https://cdn.shopify.com/s/files/1/'
budget = float(sys.argv[1]) if len(sys.argv) > 1 else 100
done = {}
for f in glob.glob('data/pu-*.json'): done.update(json.load(open(f)))
miss = json.load(open('data/photo-miss.json')) if os.path.exists('data/photo-miss.json') else {}
work = {h: [] for h in HOSTS}
for f in glob.glob('data/brand/*.json'):
    for r in json.load(open(f)).get('records', []):
        s = r.get('source') or ''
        m = re.match(r'https?://([^/]+)(/products/[^?#]+)', s if isinstance(s, str) else '')
        if m and m.group(1) in HOSTS and r['id'] not in done and r['id'] not in miss:
            work[m.group(1)].append((r['id'], 'https://' + m.group(1) + m.group(2) + '.json'))
t0 = time.time(); lock = threading.Lock(); cnt = [0, 0]
def run(h, k=0):
    for rid, u in work[h][k::2]:
        if time.time() - t0 > budget: return
        try:
            req = urllib.request.Request(u, headers={'User-Agent': 'SpecFinder-photo-index/1.0 (+https://specfinder.denelli.in)'})
            p = json.load(urllib.request.urlopen(req, timeout=15))['product']
            img = (p.get('image') or {}).get('src') or ((p.get('images') or [{}])[0].get('src'))
            with lock:
                if img and img.startswith(PRE): done[rid] = img.split('?')[0][len(PRE):]; cnt[0] += 1
                else: miss[rid] = 1; cnt[1] += 1
        except urllib.error.HTTPError as e:
            if e.code in (404, 410):
                with lock: miss[rid] = 1; cnt[1] += 1
        except Exception: pass
        time.sleep(0.7)
th = [threading.Thread(target=run, args=(h, k)) for h in HOSTS for k in (0, 1)]
[t.start() for t in th]; [t.join() for t in th]
sh = [{} for _ in range(16)]
for k, v in done.items(): sh[sum(map(ord, k)) % 16][k] = v
for i, s in enumerate(sh): json.dump(s, open('data/pu-%d.json' % i, 'w'), separators=(',', ':'))
json.dump(miss, open('data/photo-miss.json', 'w'), separators=(',', ':'))
print('added', cnt[0], 'missing', cnt[1], 'total photos', len(done), 'remaining', sum(len(v) for v in work.values()) - cnt[0] - cnt[1])
