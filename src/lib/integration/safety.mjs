// Phase 1 only: no real external writes, even with misconfigured environment.
export function assertMockWrite(mode, target) {
  if (mode !== 'MOCK' || target !== 'memory') throw new Error('External writes disabled');
}
export function normalizeProductCode(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().replace(/\.(jpeg|jpg|png)$/i, '').trim().match(/^(\d+)-(C\d+)-(\d{1,3})(?:\s*\((판매완료|세탁 필요)\))?$/);
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3].padStart(3, '0')}`;
}
export function matchInventory(codes, photos) {
  const index = new Map();
  for (const photo of photos) {
    const code = normalizeProductCode(photo.name);
    if (!code) continue;
    const entries = index.get(code) ?? [];
    entries.push(photo.id);
    index.set(code, entries);
  }
  const counts = new Map();
  for (const code of codes) counts.set(code, (counts.get(code) ?? 0) + 1);
  return codes.map(code => {
    const candidates = index.get(code) ?? [];
    if (counts.get(code) > 1 || candidates.length > 1) return {code, status:'ambiguous'};
    return candidates.length === 1 ? {code, status:'matched', fileId:candidates[0]} : {code, status:'missing'};
  });
}
export function createMockProvider() {
  const rows = new Map();
  return Object.freeze({
    list: () => structuredClone([...rows.values()]),
    insert: (mode, target, row) => {
      assertMockWrite(mode, target);
      const code = normalizeProductCode(row.code);
      if (!code || code !== row.code || rows.has(code)) throw new Error('Invalid or duplicate product code');
      rows.set(code, structuredClone(row));
      return structuredClone(row);
    }
  });
}
