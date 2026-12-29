import { formatDecimalID, formatRupiah } from '../utils/calculations.js';

export const rupiah = formatRupiah;

export const amount = (qty: number, unit: string) => `${formatDecimalID(qty)} ${unit}`;

export const percent = (value: number) => `${formatDecimalID(value)}%`;

/** "untung Rp87.115" or "rugi Rp60.890", never a minus sign. */
export function profitWords(value: number): string {
  return value < 0 ? `rugi ${formatRupiah(-value)}` : `untung ${formatRupiah(value)}`;
}
