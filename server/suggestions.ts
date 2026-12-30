import type { GoogleGenAI } from '@google/genai';
import type { RequestHandler } from 'express';
import { loadBusiness, sanitizeState } from '../src/ai/business.js';
import { suggestWithGemini } from './gemini.js';

const HOUR = 3_600_000;

/** Lets each visitor use Gemini `limit` times an hour. Counts in memory, so per running server. */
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

/** Gives back what Gemini adds to the app's own suggestions, or the reason why there is nothing. */
export function suggestionsRoute(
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
    if (!state) {
      res.status(400).json({ reason: 'bad_request' });
      return;
    }
    if (!mayAsk(req.ip ?? '')) {
      res.status(429).json({ reason: 'too_many_requests' });
      return;
    }

    const ownerLeft = new AbortController();
    res.on('close', () => ownerLeft.abort());
    try {
      const suggestions = await suggestWithGemini(ai, loadBusiness(state), ownerLeft.signal);
      res.setHeader('Cache-Control', 'no-store').json({ suggestions });
    } catch (error) {
      if (ownerLeft.signal.aborted) return;
      console.warn('Gemini gave no suggestions:', error instanceof Error ? error.message : error);
      res.status(502).json({ reason: 'failed' });
    }
  };
}
