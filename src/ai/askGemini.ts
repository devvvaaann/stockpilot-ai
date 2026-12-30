import { loadBusiness, type AiState, type Business } from './business.js';
import { runTool, type Calculation } from './tools.js';

/** What the server hands back: Gemini's words and the calculation they rest on. */
export interface GeminiSuggestion {
  title: string;
  reason: string;
  tool: string;
  args: Record<string, unknown>;
}

/** A suggestion by Gemini, with the app's own numbers for the graph and the button. */
export interface DrawnSuggestion {
  title: string;
  reason: string;
  calculation: Calculation;
}

export interface GeminiAnswer {
  /** "off": there is no key or no server, so asking again is of no use. */
  status: 'done' | 'off' | 'limit' | 'failed';
  suggestions: DrawnSuggestion[];
}

/** Only the numbers the server needs. It knows the names and other text itself. */
function compact({ provinceId, ingredients, orders, menuPrices }: AiState) {
  return {
    provinceId,
    menuPrices,
    ingredients: ingredients.map((i) => ({
      id: i.id,
      currentStock: i.currentStock,
      tomorrowPredictedPortions: i.tomorrowPredictedPortions,
      safetyStock: i.safetyStock,
      regularPrice: i.regularPrice,
      marketPrice: i.marketPrice,
      previousMarketPrice: i.previousMarketPrice,
      priceChangePct: i.priceChangePct,
      supplierQuotes: i.supplierQuotes,
    })),
    orders: orders
      .filter((order) => order.provinceId === provinceId && order.status === 'Menunggu Persetujuan')
      .map((order) => ({
        id: order.id,
        provinceId: order.provinceId,
        supplierId: order.supplierId,
        status: order.status,
        shippingCost: order.shippingCost,
        items: order.items.map(({ ingredientId, qty, unitPrice }) => ({ ingredientId, qty, unitPrice })),
      })),
  };
}

/** Changes whenever a number changes that suggestions are worked out from. */
export const basisOf = (state: AiState): string => JSON.stringify(compact(state));

/** Works the calculation out again. Nothing when it is not one the app can do. */
function draw(business: Business, raw: unknown): DrawnSuggestion | null {
  const { title, reason, tool, args } = (raw ?? {}) as Partial<GeminiSuggestion>;
  if (typeof title !== 'string' || typeof reason !== 'string' || typeof tool !== 'string') return null;
  try {
    return { title, reason, calculation: runTool(business, tool, args ?? {}) };
  } catch {
    return null;
  }
}

/** Asks the server what Gemini would add to the app's own suggestions. Never throws. */
export async function askGemini(
  state: AiState,
  { fetcher = fetch, patienceMs = 60_000 }: { fetcher?: typeof fetch; patienceMs?: number } = {}
): Promise<GeminiAnswer> {
  const nothing = (status: GeminiAnswer['status']): GeminiAnswer => ({ status, suggestions: [] });
  // Not AbortSignal.timeout: iPhones from before iOS 16 do not have it.
  const request = new AbortController();
  const limit = setTimeout(() => request.abort(), patienceMs);
  try {
    const res = await fetcher('/api/ai/suggestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: compact(state) }),
      signal: request.signal,
    });
    if ([404, 405, 503].includes(res.status)) return nothing('off');
    if (res.status === 429) return nothing('limit');
    if (!res.ok) return nothing('failed');
    const body = await res.text();
    // A host without a server gives the page itself for every address.
    if (body.trimStart().startsWith('<')) return nothing('off');

    const { suggestions } = JSON.parse(body) as { suggestions: unknown[] };
    const business = loadBusiness(state);
    return {
      status: 'done',
      suggestions: suggestions.map((raw) => draw(business, raw)).filter((suggestion) => suggestion !== null),
    };
  } catch {
    return nothing('failed');
  } finally {
    clearTimeout(limit);
  }
}

/** Asks once for the same numbers, and never again when there is no Gemini to ask. */
export function rememberAnswers(ask: (state: AiState) => Promise<GeminiAnswer> = askGemini) {
  const answers = new Map<string, Promise<GeminiAnswer>>();
  let off: GeminiAnswer | null = null;

  return (state: AiState): Promise<GeminiAnswer> => {
    if (off) return Promise.resolve(off);
    const basis = basisOf(state);
    const earlier = answers.get(basis);
    if (earlier) return earlier;

    const answer = ask(state).then((given) => {
      if (given.status === 'off') off = given;
      if (given.status !== 'done') answers.delete(basis);
      return given;
    });
    answers.set(basis, answer);
    return answer;
  };
}
