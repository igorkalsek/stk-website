export type DistanceFormatLanguage = 'sl' | 'en';

const roundedKilometers = {
  sl: new Intl.NumberFormat('sl-SI', { maximumFractionDigits: 1, useGrouping: false }),
  en: new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1, useGrouping: false })
};

const parseDistanceLabel = (value: string) => {
  const match = /^(\d+)(?:[.,](\d+))?\s*(?:km)?$/iu.exec(value);
  if (!match) return null;

  const [, integer, fraction = ''] = match;
  const whole = integer.replace(/^0+(?=\d)/, '');
  const decimals = fraction.replace(/0+$/, '');
  return decimals ? `${whole}.${decimals}` : whole;
};

export const formatRaceDistanceLabels = (values: string[], language: DistanceFormatLanguage, precision: 'compact' | 'exact' = 'compact'): string[] => {
  const byRoundedLabel = new Map<string, Set<string>>();
  const parsed = values.map((value) => {
    const text = value.trim();
    const exact = parseDistanceLabel(text);
    if (exact === null) return { text };

    const km = Number(exact);
    const rounded = Number.isFinite(km) && km >= 1 ? roundedKilometers[language].format(km) : exact;
    const distinct = byRoundedLabel.get(rounded) ?? new Set<string>();
    distinct.add(exact);
    byRoundedLabel.set(rounded, distinct);
    return { text, exact, rounded };
  });

  return parsed.map(({ text, exact, rounded }) => {
    if (exact === undefined || rounded === undefined) return text;
    // Retain precision when different disciplines share the same rounded label.
    const label = precision === 'exact' || (byRoundedLabel.get(rounded)?.size ?? 0) > 1 ? exact : rounded;
    return `${language === 'sl' ? label.replace('.', ',') : label} km`;
  });
};

export const formatRaceDistances = (value: string, language: DistanceFormatLanguage = 'sl', precision: 'compact' | 'exact' = 'compact') =>
  formatRaceDistanceLabels(value.split(';'), language, precision).filter(Boolean).join(' · ');
