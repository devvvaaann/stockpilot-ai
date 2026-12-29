import { useEffect, useRef, useState } from 'react';
import { ask } from './ask.js';
import type { AiState } from './business.js';
import { newExchange, turnsOf, withEvent, type Exchange } from './conversation.js';

/** Keeps the conversation with the assistant. One question at a time. */
export function useAssistant() {
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const running = useRef<AbortController | null>(null);

  const cancel = () => {
    running.current?.abort();
    running.current = null;
  };
  useEffect(() => cancel, []);

  const send = async (state: AiState, line: string) => {
    const question = line.trim();
    if (!question || running.current) return;
    const request = new AbortController();
    running.current = request;

    const earlier = exchanges;
    let current = newExchange(Date.now(), question);
    const show = (next: Exchange) => {
      current = next;
      setExchanges([...earlier, next]);
    };
    show(current);
    try {
      for await (const event of ask(state, turnsOf([...earlier, current]), request.signal)) {
        if (request.signal.aborted) return;
        show(withEvent(current, event));
      }
    } catch (error) {
      console.error(error);
      show({
        ...current,
        status: 'done',
        text: 'Hitungannya gagal. Coba tanyakan dengan kalimat lain.',
      });
    } finally {
      if (running.current === request) running.current = null;
    }
  };

  const stop = () => {
    cancel();
    setExchanges((all) =>
      all.map((exchange) => (exchange.status === 'working' ? { ...exchange, status: 'stopped' } : exchange))
    );
  };

  const reset = () => {
    cancel();
    setExchanges([]);
  };

  return { exchanges, send, stop, reset };
}
