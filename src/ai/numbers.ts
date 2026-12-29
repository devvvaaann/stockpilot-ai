export type AmountKind = 'rupiah' | 'percent' | 'qty' | 'portions' | 'number';

export interface Amount {
  kind: AmountKind;
  value: number;
  /** Where the amount starts in the text, so callers can tell which word it belongs to. */
  index: number;
  /** The amount as written. */
  text: string;
  /** What the last written digit stands for: 100.000 in "1,3 juta". Tells how far it was rounded. */
  step: number;
}

const AMOUNT =
  /(rp\.?\s*)?(\d+(?:[.,]\d+)*|setengah|seperempat)\s*(juta|jt|ribu|rb|k(?![a-z])|%|persen|kg|kilogram|kilo|liter|ltr|l(?![a-z])|porsi)?/gi;

const WORDS: Record<string, number> = { setengah: 0.5, seperempat: 0.25 };
const MULTIPLIER: Record<string, number> = { juta: 1e6, jt: 1e6, ribu: 1e3, rb: 1e3, k: 1e3 };

/** "1.500" is fifteen hundred and "1,5" is one and a half, the Indonesian way round. */
function parseDigits(raw: string, isRupiah: boolean): number {
  if (raw in WORDS) return WORDS[raw];
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)) {
    return Number(raw.replace(/\./g, '').replace(',', '.'));
  }
  if (isRupiah && /^\d{1,3}(,\d{3})+$/.test(raw)) return Number(raw.replace(/,/g, ''));
  return Number(raw.replace(',', '.'));
}

/** Finds the amounts in a sentence: Rupiah, percent, kilos or litres, portions. */
export function readAmounts(text: string): Amount[] {
  const found: Amount[] = [];
  for (const match of text.toLowerCase().matchAll(AMOUNT)) {
    const [, rp, digits, unit = ''] = match;
    const multiplier = MULTIPLIER[unit] ?? 1;
    const value = parseDigits(digits, Boolean(rp)) * multiplier;
    if (!Number.isFinite(value)) continue;
    const decimals = String(value / multiplier).split('.')[1]?.length ?? 0;

    let kind: AmountKind = 'number';
    if (rp || unit in MULTIPLIER) kind = 'rupiah';
    else if (unit === '%' || unit === 'persen') kind = 'percent';
    else if (unit === 'porsi') kind = 'portions';
    else if (unit) kind = 'qty';
    // A bare number this large can only be money: nobody buys 10,000 kilos.
    else if (value >= 10_000) kind = 'rupiah';

    found.push({
      kind,
      value,
      index: match.index,
      text: text.slice(match.index, match.index + match[0].length).trim(),
      step: multiplier / 10 ** decimals,
    });
  }
  return found;
}
