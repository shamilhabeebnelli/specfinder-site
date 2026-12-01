#!/usr/bin/env python3
"""Offline tests for the live-lookup parser and matching. No network."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_model import TableParser, token_match, norm

PAGE = '''<html><body><h1>Preethi Zodiac MG-218 Mixer Grinder</h1>
<table><tr><td>Model Number</td><td>MG-218</td></tr>
<tr><td>Wattage</td><td>750 W</td></tr><tr><td>MRP</td><td>Rs. 9,999</td></tr>
<tr><td>Stock</td><td>In stock</td></tr></table></body></html>'''

p = TableParser(); p.feed(PAGE)
assert len(p.rows) == 4, p.rows
assert any(r[0] == 'Model Number' and r[1] == 'MG-218' for r in p.rows)

# identity: exact normalized match required
assert norm('MG-218') == norm('mg 218')
assert norm('MG-218') != norm('MG-2180')

# token matching: hyphens, spaces and splits handled; no prefix false-positives
assert token_match('Preethi Galaxy MG225 Mixer Grinder', 'MG-225')
assert token_match('Preethi Galaxy MG 225 Mixer Grinder', 'MG225')
assert token_match('preethi-galaxy-mg225-mixer-grinder'.replace('-', ' '), 'mg225')
assert not token_match('Preethi Galaxy MG2250 Mixer Grinder', 'MG225')
assert not token_match('Preethi Zodiac MG218 Mixer Grinder', 'MG-21')
assert token_match('Borosil Prima 60 cm 1200 m3/hr Hood', '60 cm')

# price/stock rows are excluded by the adapter's label rule
SKIP = ('mrp', 'price', 'stock', 'availability', 'offer', 'deal', 'emi')
kept = [{'label': k, 'value': v} for k, v in p.rows if not any(t in k.lower() for t in SKIP)]
assert [i['label'] for i in kept] == ['Model Number', 'Wattage'], kept

print('test_fetch_model: all assertions passed')
