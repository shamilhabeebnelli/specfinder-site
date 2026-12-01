const space = value => String(value).replace(/\s+/g, ' ').trim();
const canonicalLabel = (product, section, label) => {
  const clean = space(label);
  if (product?.brand === 'Bajaj' && product?.category === 'Room heater' && section === 'Specifications' && /^Max\.\s*Wattage$/.test(clean)) return 'Max. Wattage';
  return clean;
};
export function comparisonRows(a, b) {
  const entries = product => (product?.groups ?? []).flatMap(group => group.items.map(item => ({section:group.name, sourceLabel:item.label, value:item.value, canonical:canonicalLabel(product, group.name, item.label)})));
  const lists = [entries(a), entries(b)];
  const collisions = new Set();
  for (const list of lists) {
    const seen = new Map();
    for (const entry of list) {
      const key = entry.section + ' / ' + entry.canonical;
      if (seen.has(key) && seen.get(key) !== entry.sourceLabel) collisions.add(key);
      seen.set(key, entry.sourceLabel);
    }
  }
  const maps = lists.map(list => {
    const map = new Map();
    for (const entry of list) {
      const canonicalKey = entry.section + ' / ' + entry.canonical;
      const key = collisions.has(canonicalKey) ? entry.section + ' / ' + entry.sourceLabel : canonicalKey;
      if (!map.has(key)) map.set(key, entry);
    }
    return map;
  });
  const keys = [...new Set(maps.flatMap(map => [...map.keys()]))];
  return keys.map(label => {
    const cells = maps.map(map => map.get(label));
    const values = cells.map(cell => cell?.value ?? 'Not in this table');
    const sourceLabels = cells.map(cell => cell?.sourceLabel ?? null);
    const section = cells.find(Boolean).section;
    const field = label.slice(section.length + 3);
    const internal = section === 'Source identity' && ['Manufacturer variant ID','Manufacturer SKU'].includes(field);
    const different = cells.some(cell => !cell) || space(values[0]) !== space(values[1]);
    const mapped = cells.some(cell => cell && cell.sourceLabel !== field);
    return {label, values, sourceLabels, different, internal, mapped};
  });
}
