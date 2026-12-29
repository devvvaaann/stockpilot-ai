import type { AskEvent } from './ask.js';
import type { ChatTurn, Engine } from './chat.js';
import type { Proposal } from './proposals.js';

/** One question of the owner with everything that came back. */
export interface Exchange {
  id: number;
  question: string;
  steps: { id: string; label: string; status: 'done' | 'failed'; summary?: string }[];
  cards: Proposal[];
  text: string;
  engine: Engine | null;
  /** Amounts in the text that no calculation backs up. */
  unverified: string[];
  status: 'working' | 'done' | 'stopped';
}

const EMPTY = { steps: [], cards: [], text: '', engine: null, unverified: [], status: 'working' } as const;

export function newExchange(id: number, question: string): Exchange {
  return { ...EMPTY, id, question, steps: [], cards: [], unverified: [] };
}

export function withEvent(exchange: Exchange, event: AskEvent): Exchange {
  switch (event.type) {
    case 'step': {
      const { id, label, status, summary } = event;
      return { ...exchange, steps: [...exchange.steps, { id, label, status, summary }] };
    }
    case 'proposal':
      return { ...exchange, cards: [...exchange.cards, event.proposal] };
    case 'text':
      return { ...exchange, text: exchange.text + event.text };
    case 'restart':
      return newExchange(exchange.id, exchange.question);
    case 'done':
      return { ...exchange, status: 'done', engine: event.engine, unverified: event.unverified };
  }
}

/** The conversation as the assistant gets it. A question that was stopped counts as not asked. */
export function turnsOf(exchanges: Exchange[]): ChatTurn[] {
  return exchanges
    .filter((exchange) => exchange.status !== 'stopped')
    .flatMap(({ question, text }): ChatTurn[] => [
      { role: 'user', text: question },
      ...(text ? [{ role: 'assistant' as const, text }] : []),
    ]);
}

export interface Words {
  text: string;
  strong?: true;
}
export interface Block {
  type: 'text' | 'list';
  lines: Words[][];
}

function readWords(line: string): Words[] {
  return line
    .split(/(\*\*[^*]+\*\*)/)
    .map((part): Words =>
      /^\*\*[^*]+\*\*$/.test(part)
        ? { text: part.slice(2, -2), strong: true }
        : { text: part.replaceAll('**', '') }
    )
    .filter((words) => words.text);
}

/** Splits an answer into paragraphs, lists and bold words, the only markup the app shows. */
export function parseAnswer(answer: string): Block[] {
  const blocks: Block[] = [];
  let sameParagraph = false;
  for (const raw of answer.split('\n')) {
    const line = raw.trim();
    if (!line) {
      sameParagraph = false;
      continue;
    }
    const bullet = /^[-*•]\s+(.+)$/.exec(line);
    const type = bullet ? 'list' : 'text';
    const words = readWords(bullet ? bullet[1] : line.replace(/^#+\s*/, ''));
    const last = blocks.at(-1);
    if (last?.type === type && (type === 'list' || sameParagraph)) last.lines.push(words);
    else blocks.push({ type, lines: [words] });
    sameParagraph = true;
  }
  return blocks;
}
