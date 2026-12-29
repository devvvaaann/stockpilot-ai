import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newExchange, parseAnswer, turnsOf, withEvent } from '../src/ai/conversation.js';
import { answerLocally } from '../src/ai/localAgent.js';
import { stall } from './helpers.js';

const answered = (question: string) =>
  [...answerLocally(stall(), [{ role: 'user', text: question }])].reduce(withEvent, newExchange(1, question));

test('an exchange collects the steps, the cards and the answer', () => {
  const exchange = answered('modal 500rb beli apa dulu?');
  assert.equal(exchange.status, 'done');
  assert.equal(exchange.engine, 'local');
  assert.equal(exchange.steps.length, 1);
  assert.equal(exchange.cards.length, 1);
  assert.match(exchange.text, /89 dari 110 porsi/);
});

test('a restart forgets the half answer', () => {
  const half = [
    { type: 'step', id: 'a', label: 'Mencari', status: 'done' } as const,
    { type: 'text', text: 'Belanja ha' } as const,
  ].reduce(withEvent, newExchange(1, 'belanja apa?'));
  const { steps, text, cards, status } = withEvent(half, { type: 'restart' });
  assert.deepEqual({ steps, text, cards, status }, { steps: [], text: '', cards: [], status: 'working' });
});

test('the conversation so far leaves out what the owner stopped', () => {
  const first = answered('stok aman?');
  const stopped = { ...newExchange(2, 'salah ketik'), status: 'stopped' as const };
  const asking = newExchange(3, 'belanja apa?');
  assert.deepEqual(turnsOf([first, stopped, asking]), [
    { role: 'user', text: 'stok aman?' },
    { role: 'assistant', text: first.text },
    { role: 'user', text: 'belanja apa?' },
  ]);
});

test('reads paragraphs, lists and bold amounts', () => {
  assert.deepEqual(parseAnswer('Cukup **87 porsi**, kurang 23.\n\nBeli dulu:\n- Ayam **5 kg**\n- Cabai'), [
    { type: 'text', lines: [[{ text: 'Cukup ' }, { text: '87 porsi', strong: true }, { text: ', kurang 23.' }]] },
    { type: 'text', lines: [[{ text: 'Beli dulu:' }]] },
    { type: 'list', lines: [[{ text: 'Ayam ' }, { text: '5 kg', strong: true }], [{ text: 'Cabai' }]] },
  ]);
});

test('markup the app does not use is shown as plain words', () => {
  assert.deepEqual(parseAnswer('## Belanja\n* Ayam\n• Cabai\n**Total belum'), [
    { type: 'text', lines: [[{ text: 'Belanja' }]] },
    { type: 'list', lines: [[{ text: 'Ayam' }], [{ text: 'Cabai' }]] },
    { type: 'text', lines: [[{ text: 'Total belum' }]] },
  ]);
});

test('lines of one paragraph stay together', () => {
  assert.deepEqual(parseAnswer('Baris satu\nBaris dua'), [
    { type: 'text', lines: [[{ text: 'Baris satu' }], [{ text: 'Baris dua' }]] },
  ]);
});
