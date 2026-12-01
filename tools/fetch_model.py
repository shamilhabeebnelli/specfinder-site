#!/usr/bin/env python3
"""Spec Finder live lookup: verified first fetch of one model into the shared catalogue.

Design rules (inherited from the private local proof):
- Only official brand sources, reached through their public product listing.
- Exact model identity must verify against the source; ambiguous or conflicting
  identity refuses the fetch instead of guessing.
- Labeled specifications are attached only when the source page's own model row
  matches the requested identity. Price, stock and availability rows are never
  captured. No source is retried after a refusal (401/403/429 or a bot wall).
- One polite request per step, a fixed identifying User-Agent, no crawling.

Today the only adapter is Preethi (official Shopify store). Other brands need a
reviewed adapter per source; the workflow reports them as unsupported instead of
fetching anything.
"""
import argparse, datetime, json, os, re, sys, time
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError

UA = 'ProductSpecFinder/1.0 (owner-requested model lookup; one official page, cached)'
ROOT = Path(__file__).resolve().parent.parent

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *a, **k): return None

def fetch(url, binary=False):
    req = Request(url, headers={'User-Agent': UA})
    try:
        with build_opener(NoRedirect()).open(req, timeout=30) as r:
            body = r.read(8_000_000)
            return r.status, body if binary else body.decode('utf-8', 'replace')
    except HTTPError as e:
        return e.code, b'' if binary else ''

def norm(s):
    return re.sub(r'[^a-z0-9]', '', str(s).lower())

def token_match(text, query):
    """True when the normalized query equals one token or a run of tokens."""
    tokens = re.findall(r'[a-z0-9]+', text.lower())
    q = norm(query)
    if not q: return False
    for i in range(len(tokens)):
        joined = ''
        for j in range(i, min(i + 3, len(tokens))):
            joined += tokens[j]
            if joined == q: return True
            if len(joined) >= len(q): break
    return False

class TableParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.table = 0; self.inrow = False; self.incell = False
        self.rows = []; self.cells = []; self.parts = []
    def handle_starttag(self, t, a):
        if t == 'table': self.table += 1
        if t == 'tr' and self.table: self.inrow = True; self.cells = []
        if t in ('td', 'th') and self.inrow: self.incell = True; self.parts = []
    def handle_data(self, d):
        if self.incell: self.parts.append(d)
    def handle_endtag(self, t):
        if t in ('td', 'th') and self.incell:
            self.cells.append(' '.join(''.join(self.parts).split())); self.incell = False
        if t == 'tr' and self.inrow:
            if len(self.cells) == 2: self.rows.append(self.cells)
            self.inrow = False
        if t == 'table': self.table = max(0, self.table - 1)

SKIP_LABEL = ('mrp', 'price', 'stock', 'availability', 'offer', 'deal', 'emi')
TYPE_MAP = {'mixer grinder': 'Kitchen appliance', 'induction cooktop': 'Kitchen appliance',
            'electric kettle': 'Kitchen appliance', 'gas stove': 'Kitchen appliance',
            'cooker': 'Kitchen appliance', 'chimney': 'Kitchen appliance'}

def slug(b):
    return re.sub(r'[^a-z0-9]+', '-', b.lower()).strip('-')

class FetchError(Exception):
    def __init__(self, code, message):
        super().__init__(message); self.code = code

# ---------------------------------------------------------------- Preethi
PREETHI = 'https://www.shop.preethi.in'

def preethi_candidates(model):
    found, page = [], 1
    while page <= 10:
        status, body = fetch(f'{PREETHI}/products.json?limit=250&page={page}')
        if status in (401, 403, 429):
            raise FetchError('refused', f'Official store refused the listing request (HTTP {status}); stopped without retry.')
        if status != 200:
            raise FetchError('source_error', f'Official store listing returned HTTP {status}.')
        prods = json.loads(body)['products']
        if not prods: break
        for p in prods:
            if token_match(p['title'], model) or token_match(p['handle'].replace('-', ' '), model):
                found.append(p)
        if len(prods) < 250: break
        page += 1
        time.sleep(1)
    return found

def preethi_fetch(brand, model, outdir):
    cands = preethi_candidates(model)
    if not cands:
        raise FetchError('not_found', f'"{model}" was not found in the official Preethi store listing. Not added.')
    exact = [p for p in cands if token_match(p['title'], model)]
    pick = (exact or cands)
    if len(pick) > 1:
        names = '; '.join(p['title'][:70] for p in pick[:5])
        raise FetchError('ambiguous', f'More than one official-store product matches "{model}": {names}. Not added; needs a human pick.')
    prod = pick[0]
    url = f'{PREETHI}/products/{prod["handle"]}'
    status, html = fetch(url)
    if status in (401, 403, 429) or any(x in html[:15000].lower() for x in ('you have been blocked', 'access denied', 'verify you are human')):
        raise FetchError('refused', 'Official store refused the product page; stopped without retry.')
    if status != 200:
        raise FetchError('source_error', f'Official product page returned HTTP {status}.')

    parser = TableParser(); parser.feed(html)
    rows = parser.rows
    verified_table = False
    items = []
    if rows:
        model_rows = [r for r in rows if 'model' in r[0].lower()]
        if not any(norm(r[1]) == norm(model) for r in model_rows):
            raise FetchError('identity_unverified',
                f'The official page for "{prod["title"][:70]}" has a specification table but its model row does not exactly match "{model}". Not added; needs review.')
        verified_table = True
        items = [{'label': k, 'value': v} for k, v in rows
                 if not any(t in k.lower() for t in SKIP_LABEL) and k.strip() and v.strip()]

    today = datetime.date.today().isoformat()
    run = os.environ.get('GITHUB_SERVER_URL', '') + '/' + os.environ.get('GITHUB_REPOSITORY', '') + '/actions/runs/' + os.environ.get('GITHUB_RUN_ID', '')
    run = run if os.environ.get('GITHUB_RUN_ID') else 'local run'
    desc = ' '.join(re.sub('<[^>]+>', ' ', prod.get('body_html') or '').split())
    notes = [f'Live lookup: first fetched {today} from the official Preethi store by the GitHub Actions pipeline ({run}).']
    if verified_table:
        notes.append('Identity verified: the source page specification table lists this exact model. Marketing, price and stock rows are excluded by rule.')
    else:
        notes.append('Identity verified by an exact model match in the official store listing; the product page carries no labeled specification table, so this is an identity capture.')
        if desc: notes.append('Source description (marketing copy, not labeled specifications): ' + desc[:400])
    notes.append('Source units, spellings and wording are kept as published.')

    record = {
        'id': 'Preethi-' + prod['handle'],
        'brand': 'Preethi',
        'model': prod['title'],
        'title': prod['title'],
        'summary': (desc[:150] + '…') if len(desc) > 150 else desc,
        'source': url,
        'image': (prod.get('images') or [{}])[0].get('src'),
        'photo': None,
        'checked': today,
        'kind': 'capture',
        'category': TYPE_MAP.get((prod.get('product_type') or '').lower(), 'Other'),
        'groups': [{'name': 'Specifications', 'items': items}] if items
                  else [{'name': 'Source identity', 'items': [{'label': 'Product name', 'value': prod['title']}]}],
        'notes': notes,
        'identityOnly': not items,
        'liveLookup': True,
    }

    # One CDN photo, cached into the repo (Preethi's Shopify CDN; single file).
    photo_rel = None
    if record['image']:
        ext = os.path.splitext(record['image'].split('?')[0])[1] or '.jpg'
        if re.fullmatch(r'\.[a-z0-9]{2,5}', ext):
            status, blob = fetch(record['image'], binary=True)
            if status == 200 and blob:
                photo_rel = f'photos/live/{prod["handle"]}{ext}'
                target = ROOT / photo_rel
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(blob)
    return record, photo_rel, verified_table

ADAPTERS = {'preethi': preethi_fetch}

# ---------------------------------------------------------------- merge
def merge(record, photo_rel):
    bf = ROOT / 'data' / 'brand' / (slug(record['brand']) + '.json')
    data = json.loads(bf.read_text())
    if any(r['id'] == record['id'] for r in data['records']):
        return False
    data['records'].append(record)
    data['records'].sort(key=lambda r: r['id'])
    bf.write_text(json.dumps(data, separators=(',', ':')))
    if photo_rel:
        pf = ROOT / 'data' / 'photos.json'
        photos = json.loads(pf.read_text())
        photos[record['model']] = photo_rel
        pf.write_text(json.dumps(photos, separators=(',', ':')))
    ix = ROOT / 'data' / 'index.json'
    index = json.loads(ix.read_text())
    entry = [record['id'], record['brand'], record['model'], str(record.get('category') or 'Other'), 1 if record.get('identityOnly') else 0]
    index['items'] = [i for i in index['items'] if i[0] != record['id']] + [entry]
    index['items'].sort(key=lambda i: i[0])
    for m in index['brands']:
        if m['b'] == record['brand']:
            m['n'] = sum(1 for i in index['items'] if i[1] == record['brand'])
            m['cats'] = sorted({i[3] for i in index['items'] if i[1] == record['brand']})
    ix.write_text(json.dumps(index, separators=(',', ':')))
    return True

# ---------------------------------------------------------------- entry
def parse_event(path):
    ev = json.loads(Path(path).read_text())
    if 'issue' in ev:
        body = ev['issue'].get('body') or ''
        gb = re.search(r'###\s*Brand\s*\n+\s*(.+)', body)
        gm = re.search(r'###\s*Model\s*\n+\s*(.+)', body)
        if not (gb and gm):
            raise FetchError('bad_request', 'Issue body does not follow the model-request template (### Brand / ### Model).')
        return gb.group(1).strip(), gm.group(1).strip(), ev['issue']['number']
    inp = ev.get('inputs') or {}
    return (inp.get('brand') or '').strip(), (inp.get('model') or '').strip(), None

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--brand'); ap.add_argument('--model')
    ap.add_argument('--event'); ap.add_argument('--out')
    a = ap.parse_args()
    issue = None
    if a.event:
        brand, model, issue = parse_event(a.event)
    else:
        brand, model = a.brand, a.model
    result = {'brand': brand, 'model': model, 'changed': False}
    try:
        if not brand or not model:
            raise FetchError('bad_request', 'Brand and model are both required.')
        adapter = ADAPTERS.get(brand.lower())
        if not adapter:
            raise FetchError('unsupported_brand',
                f'No verified source adapter for {brand} yet. Live fetch runs automatically only for brands with a reviewed adapter (today: Preethi); this one needs manual curation.')
        record, photo_rel, verified_table = adapter(brand, model, ROOT)
        added = merge(record, photo_rel)
        result.update(changed=added, status='added' if added else 'already_present',
                      id=record['id'], identityOnly=record['identityOnly'],
                      specs=len(record['groups'][0]['items']) if not record['identityOnly'] else 0,
                      source=record['source'], photo=bool(photo_rel),
                      commit=('Live lookup: add ' + record['id'] if added else 'Live lookup: already present ' + record['id']))
        line1 = f"**{brand} {model}** — {'added to the shared catalogue' if added else 'is already in the catalogue'}: {record['id']}."
        line2 = ('Labeled specifications captured: ' + str(result['specs']) + '.') if not record['identityOnly'] else 'Identity capture only: the official page carries no labeled specification table.'
        result['markdown'] = f"{line1}\n\n{line2}\n\nSource: {record['source']}\nPhoto cached: {'yes' if photo_rel else 'no'}.\nThe site updates when the Pages deploy finishes, usually within a few minutes."
    except FetchError as e:
        result.update(status=e.code, markdown=f'**{brand} {model}** — not added. {e}')
    except (URLError, TimeoutError) as e:
        result.update(status='network', markdown=f'**{brand} {model}** — not added. Network error reaching the official source: {e}')
    if a.out:
        Path(a.out).write_text(json.dumps(result))
    print(result['markdown'])
    return 0

if __name__ == '__main__':
    sys.exit(main())
