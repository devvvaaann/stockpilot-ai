import type { GoogleGenAI } from '@google/genai';
import type { RequestHandler } from 'express';
import { loadBusiness, sanitizeState } from '../src/ai/business.js';
import { MAX_TEXT, MAX_TURNS, type ChatEvent, type ChatTurn } from '../src/ai/chat.js';
import { answerWithGemini } from './gemini.js';

const HOUR = 3_600_000;

/** Lets each visitor ask `limit` questions an hour. Counts in memory, so per running server. */
export function hourlyLimit(limit: number, now: () => number = Date.now) {
  const visitors = new Map<string, { since: number; count: number }>();
  return (visitor: string): boolean => {
    if (visitors.size > 5_000) {
      for (const [id, { since }] of visitors) if (now() - since > HOUR) visitors.delete(id);
    }
    let entry = visitors.get(visitor);
    if (!entry || now() - entry.since > HOUR) {
      entry = { since: now(), count: 0 };
      visitors.set(visitor, entry);
    }
    entry.count++;
    return entry.count <= limit;
  };
}

/** The recent part of the conversation, or null when it is not a conversation. */
function readTurns(raw: unknown): ChatTurn[] | null {
  if (!Array.isArray(raw)) return null;
  const turns: ChatTurn[] = [];
  for (const turn of raw.slice(-MAX_TURNS)) {
    const { role, text } = (turn ?? {}) as Partial<ChatTurn>;
    if ((role !== 'user' && role !== 'assistant') || typeof text !== 'string' || !text.trim()) return null;
    if (turns.length || role === 'user') turns.push({ role, text: text.trim().slice(0, MAX_TEXT) });
  }
  return turns.at(-1)?.role === 'user' ? turns : null;
}

/**
 * Streams an answer as one JSON object per line. Whenever Gemini cannot answer,
 * the app is told so and answers with its own rules instead.
 */
export function chatRoute(
  gemini: () => GoogleGenAI | null,
  mayAsk: (visitor: string) => boolean
): RequestHandler {
  return async (req, res) => {
    const ai = gemini();
    if (!ai) {
      res.status(503).json({ reason: 'no_key' });
      return;
    }
    const state = sanitizeState(req.body?.state);
    const turns = readTurns(req.body?.turns);
    if (!state || !turns) {
      res.status(400).json({ reason: 'bad_request' });
      return;
    }
    if (!mayAsk(req.ip ?? '')) {
      res.status(429).json({ reason: 'too_many_questions' });
      return;
    }

    const ownerLeft = new AbortController();
    res.on('close', () => ownerLeft.abort());
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    // Tells the app at once that an answer is on its way.
    res.flushHeaders();
    const send = (event: ChatEvent | { type: 'failed' }) => res.write(`${JSON.stringify(event)}\n`);
    try {
      for await (const event of answerWithGemini(ai, loadBusiness(state), turns, ownerLeft.signal)) {
        send(event);
      }
    } catch (error) {
      if (ownerLeft.signal.aborted) return;
      console.warn('Gemini could not answer:', error instanceof Error ? error.message : error);
      send({ type: 'failed' });
    }
    res.end();
  };
}
