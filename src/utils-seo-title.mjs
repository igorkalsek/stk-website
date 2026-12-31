// Bing flags titles longer than 70 characters. Treat this as a display guideline,
// not a reason to clip an official event name or silently change its identity.
const preferredMax = 69;
const longBrands = [
  ['Slovenski Tekaški Koledar', ['STK']],
  ['Run Slovenia Race Calendar', ['Run Slovenia', 'STK EN', 'EN']]
];
const length = (value) => [...value].length;

/** @param {string} fullTitle */
export function compactSearchTitle(fullTitle) {
  if (length(fullTitle) <= preferredMax) return fullTitle;
  for (const [brand, shortBrands] of longBrands) {
    const suffix = ` | ${brand}`;
    if (!fullTitle.endsWith(suffix)) continue;
    const primary = fullTitle.slice(0, -suffix.length).trimEnd();
    if (!primary) return fullTitle;
    for (const shortBrand of shortBrands) {
      const compact = `${primary} | ${shortBrand}`;
      if (length(compact) <= preferredMax) return compact;
    }
    return primary;
  }
  return fullTitle;
}
