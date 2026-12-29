import { loadBusiness, MAX_ORDERS, type AiState } from './business.js';
import { MAX_TEXT, MAX_TURNS, type ChatEvent, type ChatTurn } from './chat.js';
import { answerLocally } from './localAgent.js';

/** `restart` means: forget what came so far, the answer begins again. */
export type AskEvent = ChatEvent | { type: 'restart' };

/** Only the numbers the server needs. It knows the names and other text itself. */
function compact({ provinceId, ingredients, orders, menuPrices }: AiState) {
  const own = orders.filter((order) => order.provinceId === provinceId);
  const isWaiting = (order: (typeof own)[number]) => order.status === 'Menunggu Persetujuan';
  return {
    provinceId,
    menuPrices,
    ingredients: ingredients.map((i) => ({
      id: i.id,
      currentStock: i.currentStock,
      safetyStock: i.safetyStock,
      regularPrice: i.regularPrice,
      marketPrice: i.marketPrice,
      previousMarketPrice: i.previousMarketPrice,
      priceChangePct: i.priceChangePct,
      supplierQuotes: i.supplierQuotes,
    })),
    orders: [...own.filter(isWaiting), ...own.filter((order) => !isWaiting(order))]
      .slice(0, MAX_ORDERS)
      .map((order) => ({
        id: order.id,
        poNumber: order.poNumber,
        provinceId: order.provinceId,
        supplierId: order.supplierId,
        status: order.status,
        shippingCost: order.shippingCost,
        items: order.items.map(({ ingredientId, qty, unitPrice }) => ({ ingredientId, qty, unitPrice })),
      })),
  };
}

async function* fromServer(
  state: AiState,
  turns: ChatTurn[],
  signal: AbortSignal,
  fetcher: typeof fetch,
  patienceMs: number,
  answerMs: number
): AsyncGenerator<ChatEvent> {
  // Not AbortSignal.any: iPhones from before iOS 17.4 do not have it.
  const request = new AbortController();
  const cancel = () => request.abort();
  signal.addEventListener('abort', cancel);
  let limit = setTimeout(cancel, patienceMs);
  try {
    const res = await fetcher('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        state: compact(state),
        turns: turns.slice(-MAX_TURNS).map(({ role, text }) => ({ role, text: text.slice(0, MAX_TEXT) })),
      }),
      signal: request.signal,
    });
    clearTimeout(limit);
    if (!res.ok || !res.body) return;
    // The server itself stops after 50 seconds, so by then the connection must be lost.
    limit = setTimeout(cancel, answerMs);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let unread = '';
    for (;;) {
      const { done, value } = await reader.read();
      unread += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = unread.split('\n');
      unread = done ? '' : lines.pop()!;
      for (const line of lines.filter(Boolean)) {
        const event = JSON.parse(line) as ChatEvent | { type: 'failed' };
        if (event.type === 'failed') return;
        yield event;
      }
      if (done) return;
    }
  } finally {
    clearTimeout(limit);
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}

/**
 * Asks the server, where Gemini answers. Without a connection, a key or a complete
 * answer the app answers by itself, so the owner never ends up with an error.
 */
export async function* ask(
  state: AiState,
  turns: ChatTurn[],
  signal: AbortSignal,
  {
    fetcher = fetch,
    patienceMs = 8_000,
    answerMs = 60_000,
  }: { fetcher?: typeof fetch; patienceMs?: number; answerMs?: number } = {}
): AsyncGenerator<AskEvent> {
  let begun = false;
  try {
    for await (const event of fromServer(state, turns, signal, fetcher, patienceMs, answerMs)) {
      begun = true;
      yield event;
      if (event.type === 'done') return;
    }
  } catch {
    // The app's own answer follows.
  }
  if (signal.aborted) return;
  if (begun) yield { type: 'restart' };
  yield* answerLocally(loadBusiness(state), turns);
}
