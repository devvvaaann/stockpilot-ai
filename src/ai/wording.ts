import { formatDecimalID, formatRupiah } from '../utils/calculations.js';
import type { Coverage } from './coverage.js';

export const rupiah = formatRupiah;

export const amount = (qty: number, unit: string) => `${formatDecimalID(qty)} ${unit}`;

export const percent = (value: number) => `${formatDecimalID(value)}%`;

export const listNames = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} dan ${names.at(-1)}` : names[0];

/** "untung Rp87.115" or "rugi Rp60.890", never a minus sign. */
export function profitWords(value: number): string {
  return value < 0 ? `rugi ${formatRupiah(-value)}` : `untung ${formatRupiah(value)}`;
}

/** What runs out during the day, and which dishes stop because of it. */
export function shortageSentences({ stops, menus }: Pick<Coverage, 'stops' | 'menus'>): string[] {
  const sentences = stops
    .filter((stop) => !stop.endsDay)
    .map((stop) => {
      const portions = menus
        .filter((menu) => stop.menus.includes(menu.name))
        .reduce((sum, menu) => sum + menu.covered, 0);
      return portions === 0
        ? `${stop.name} habis, jadi ${listNames(stop.menus)} belum bisa dijual.`
        : `${stop.name} habis duluan, jadi ${listNames(stop.menus)} cuma cukup ${portions} porsi.`;
    });

  // Whatever ends the day runs out at the same moment, so it fits in one sentence.
  const last = stops.filter((stop) => stop.endsDay);
  if (last.length) {
    const names = listNames(last.map((stop) => stop.name));
    const isFirst = !sentences.length;
    if (last[0].afterPortions === 0) {
      sentences.push(
        isFirst ? `${names} habis, jadi belum bisa jualan.` : `Menu lain juga belum bisa dijual, karena ${names} habis.`
      );
    } else {
      sentences.push(isFirst ? `${names} habis duluan.` : `Untuk menu lain, ${names} yang habis duluan.`);
    }
  }
  return sentences;
}

/** What tomorrow brings with the stock as it is. */
export function dayWithoutShopping({
  covered,
  dayProfit,
  profitAtTarget,
}: {
  covered: number;
  dayProfit: number;
  profitAtTarget: number;
}): string {
  const result = `Kalau tidak belanja dulu, besok ${profitWords(dayProfit)}`;
  if (covered === 0) return `${result} karena biaya tetap jalan terus.`;
  if (dayProfit < 0) return `${result} walau semuanya laku.`;
  return profitAtTarget > dayProfit ? `${result}, padahal bisa ${profitWords(profitAtTarget)}.` : `${result}.`;
}
