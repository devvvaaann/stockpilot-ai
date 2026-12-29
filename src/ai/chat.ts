import type { Proposal } from './proposals.js';

/** How much of a conversation goes along with a question. */
export const MAX_TURNS = 12;
export const MAX_TEXT = 2_000;

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

/** Who wrote the answer: Gemini, or the rules built into the app. */
export type Engine = 'gemini' | 'local';

/** What the assistant sends while it works on an answer. */
export type ChatEvent =
  | { type: 'step'; id: string; label: string; status: 'done' | 'failed'; summary?: string }
  | { type: 'text'; text: string }
  | { type: 'proposal'; proposal: Proposal }
  /** `unverified` lists amounts in the answer that no tool result backs up. */
  | { type: 'done'; engine: Engine; unverified: string[] };
