// Kidscloset operating sheet: garment measurements in cm, not child height.
// Columns: size, top length/shoulder/chest/sleeve, bottom length/waist/rise/thigh (min,max).
const rows = [[60,27,30,20,22,25,28,20,23,31,35,18,20,17,19,14,16],[70,29,32,21,23,26,29,22,25,35,39,19,21,18,20,15,17],[80,31,35,22,25,27,31,24,28,39,44,20,22,18,20,16,18],[90,34,38,23,27,29,33,27,31,43,48,20,23,19,21,17,19],[100,38,42,27,32,32,36,31,35,48,54,21,24,19,22,18,21],[110,41,45,29,34,34,39,34,38,54,61,22,25,20,23,19,22],[120,45,49,31,37,36,42,37,41,61,68,23,26,20,24,21,24],[130,49,53,34,40,39,45,40,44,68,75,24,28,21,25,22,26],[140,53,57,36,43,42,48,43,48,75,82,25,29,22,26,24,28],[150,57,61,39,46,45,51,47,52,82,89,27,31,23,27,26,30],[160,61,65,42,49,48,54,51,56,89,96,29,33,24,28,28,32]];
export function recommendSize(category: string, measurements: Record<string, string | number> = {}) {
  if (category !== '상의' && category !== '하의') return null;
  const keys = category === '상의' ? ['length','shoulder','chest','sleeve'] : ['length','waist','rise','thigh'];
  const offset = category === '상의' ? 1 : 9;
  const values = keys.map((key, i) => ({ key, i, value: Number(measurements[key]) })).filter(v => Number.isFinite(v.value) && v.value > 0);
  if (values.length < 2) return null;
  const candidates = rows.map(row => ({
    size: row[0],
    matches: values.filter(v => v.value >= row[offset + 2*v.i] && v.value <= row[offset + 2*v.i+1]).length,
  })).filter(r => r.matches === values.length);
  return { sizes: candidates.map(r => r.size), count: values.length };
}
