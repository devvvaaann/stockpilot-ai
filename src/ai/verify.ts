import { readAmounts } from './numbers.js';

/** Every number in a set of tool results, messages and other data the AI was given. */
export function collectNumbers(source: unknown): number[] {
  if (typeof source === 'number') return [source];
  if (typeof source === 'string') return readAmounts(source).map((amount) => amount.value);
  if (typeof source === 'object' && source !== null) {
    return Object.values(source).flatMap(collectNumbers);
  }
  return [];
}

/**
 * Lists the amounts in an answer that match none of the known numbers: money,
 * percentages, weights and portions. Money and percentages may be rounded as far
 * as the written digits show it, so "Rp1,3 juta" passes for 1.284.350 and
 * "Rp1.300.000" does not. Weights and portions are what gets bought, so they
 * have to be exact.
 */
export function findUnverified(answer: string, known: number[]): string[] {
  const unverified = readAmounts(answer).filter(({ kind, value, step }) => {
    if (kind === 'number') return false;
    const slack = kind === 'qty' || kind === 'portions' ? 0 : step / 2;
    return !known.some((n) => Math.abs(Math.abs(n) - value) <= slack + 1e-6);
  });
  return [...new Set(unverified.map((amount) => amount.text))];
}
