// Bing flags titles longer than 70 characters. Treat this as a display guideline,
// not a reason to clip an official event name or silently change its identity.
const preferredMax = 69;
const longBrands = ['Slovenski Tekaški Koledar', 'Run Slovenia Race Calendar'];
const length = (value) => [...value].length;

/** @param {string} fullTitle */
export function compactSearchTitle(fullTitle) {
  if (length(fullTitle) <= preferredMax) return fullTitle;
  for (const brand of longBrands) {
    const suffix = ` | ${brand}`;
    if (!fullTitle.endsWith(suffix)) continue;
    const primary = fullTitle.slice(0, -suffix.length).trimEnd();
    if (!primary) return fullTitle;
    const compact = `${primary} | STK`;
    return length(compact) <= preferredMax ? compact : primary;
  }
  return fullTitle;
}
