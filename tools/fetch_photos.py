#!/usr/bin/env python3
"""Collect real product photo URLs for SpecFinder records from the brand's own Shopify store.
Reads the record's `source` product page, asks <source>.json (public Shopify product JSON) for its first image.
Writes data/photo-urls.json: {record id: image url}. Resumable, polite (one request per host every 0.7 s).
Never invents an image: records without a returned image are left out."""
import json, glob, sys, time, threading, urllib.request, re, os
HOSTS = {'myborosil.com', 'www.wonderchef.com', 'www.shop.preethi.in'}
OUT = 'data/photo-urls.json'
budget = float(sys.argv[1]) if len(sys.argv) > 1 else 100
done = json.load(open(OUT)) if os.path.exists(OUT) else {}
miss = json.load(open('data/photo-miss.json')) if os.path.exists('data/photo-miss.json') else {}
work = {h: [] for h in HOSTS}
for f in glob.glob('data/brand/*.json'):
    for r in json.load(open(f)).get('records', []):
        s = r.get('source') or ''
        m = re.match(r'https?://([^/]+)(/products/[^?#]+)', s if isinstance(s, str) else '')
        if m and m.group(1) in HOSTS and r['id'] not in done and r['id'] not in miss:
            work[m.group(1)].append((r['id'], 'https://' + m.group(1) + m.group(2) + '.json'))
t0 = time.time(); lock = threading.Lock(); cnt = [0, 0]
def run(h):
    for rid, u in work[h]:
        if time.time() - t0 > budget: return
        try:
            req = urllib.request.Request(u, headers={'User-Agent': 'SpecFinder-photo-index/1.0 (+https://specfinder.denelli.in)'})
            j = json.load(urllib.request.urlopen(req, timeout=15))
            p = j['product']; img = (p.get('image') or {}).get('src') or ((p.get('images') or [{}])[0].get('src'))
            with lock:
                if img: done[rid] = img.split('?')[0]; cnt[0] += 1
                else: miss[rid] = 1; cnt[1] += 1
        except urllib.error.HTTPError as e:
            if e.code in (404, 410):
                with lock: miss[rid] = 1; cnt[1] += 1
        except Exception: pass
        time.sleep(0.7)
th = [threading.Thread(target=run, args=(h,)) for h in HOSTS]
[t.start() for t in th]; [t.join() for t in th]
json.dump(done, open(OUT, 'w'), separators=(',', ':')); json.dump(miss, open('data/photo-miss.json', 'w'), separators=(',', ':'))
print('added', cnt[0], 'missing', cnt[1], 'total photos', len(done), 'remaining', sum(len(v) for v in work.values()) - cnt[0] - cnt[1])
