import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Check, ChevronDown, ChevronRight, Square, TriangleAlert, X } from 'lucide-react';
import { stallBrief, suggestQuestions, type StallBrief } from '../ai/brief';
import type { Business } from '../ai/business';
import { parseAnswer, type Exchange } from '../ai/conversation';
import type { Proposal } from '../ai/proposals';
import { dayWithoutShopping, profitWords, shortageSentences } from '../ai/wording';
import { PortionRuler } from './PortionRuler';
import { ProposalCard } from './ProposalCard';

interface AssistantTabProps {
  business: Business;
  exchanges: Exchange[];
  usedCardIds: string[];
  onAsk: (question: string) => void;
  onStop: () => void;
  onReset: () => void;
  onAccept: (proposal: Proposal) => void;
  onOpenOrders: () => void;
}

function headline({ target, covered, stops }: StallBrief): string {
  if (covered >= target) return `Stok cukup untuk semua ${target} porsi besok`;
  if (covered === 0) {
    const gone = stops.filter((stop) => stop.endsDay);
    return `${gone.length > 1 ? `${gone.length} bahan` : gone[0].name} habis, besok belum bisa jualan`;
  }
  return `Stok cukup untuk ${covered} dari ${target} porsi besok`;
}

function consequence(brief: StallBrief): string {
  const { target, covered, profitAsIs, profitAtTarget, drafts } = brief;
  if (covered >= target) return `Kalau semua terjual, besok ${profitWords(profitAtTarget)}.`;
  const withoutShopping = dayWithoutShopping({ covered, dayProfit: profitAsIs, profitAtTarget });
  const withDrafts =
    drafts && drafts.covered > covered
      ? ` Draf di Pesanan menaikkannya jadi ${drafts.covered} porsi.`
      : '';
  const shortage = covered > 0 ? `${shortageSentences(brief).join(' ')} ` : '';
  return `${shortage}${withoutShopping}${withDrafts}`;
}

const AnswerText: React.FC<{ text: string }> = ({ text }) => (
  <div className="space-y-2.5 text-[15px] leading-relaxed text-white/90">
    {parseAnswer(text).map((block, i) => {
      const lines = block.lines.map((words, line) => {
        const content = words.map((part, j) =>
          part.strong ? (
            <strong key={j} className="font-semibold text-white">
              {part.text}
            </strong>
          ) : (
            part.text
          )
        );
        return block.type === 'list' ? (
          <li key={line}>{content}</li>
        ) : (
          <React.Fragment key={line}>
            {line > 0 && <br />}
            {content}
          </React.Fragment>
        );
      });
      return block.type === 'list' ? (
        <ul key={i} className="list-disc space-y-1 pl-5 marker:text-white/50">
          {lines}
        </ul>
      ) : (
        <p key={i}>{lines}</p>
      );
    })}
  </div>
);

const StepList: React.FC<{ steps: Exchange['steps'] }> = ({ steps }) => (
  <ul className="space-y-1.5 text-[13px] text-white/75">
    {steps.map((step, i) => (
      <li key={i} className="flex gap-2">
        {step.status === 'done' ? (
          <Check aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/60" />
        ) : (
          <X aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/60" />
        )}
        <span>
          {step.label}
          {step.summary && <span className="block text-white/65">{step.summary}</span>}
        </span>
      </li>
    ))}
  </ul>
);

/** Says who wrote the answer, and opens to show which sums it rests on. */
const Origin: React.FC<{ exchange: Exchange }> = ({ exchange }) => {
  const { engine, steps } = exchange;
  if (!engine) return null;
  const writer = engine === 'gemini' ? 'Dijawab Gemini' : 'Dijawab aplikasi, tanpa Gemini';
  if (!steps.length) return <p className="text-[13px] text-white/65">{writer}</p>;
  return (
    <details className="group">
      <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center gap-1 text-[13px] text-white/65 hover:text-white [&::-webkit-details-marker]:hidden">
        {writer}, {steps.length} hitungan
        <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-2 pt-1">
        <StepList steps={steps} />
      </div>
    </details>
  );
};

const Questions: React.FC<{ questions: string[]; isBusy: boolean; onAsk: (q: string) => void }> = ({
  questions,
  isBusy,
  onAsk,
}) => (
  <ul className="divide-y divide-white/10">
    {questions.map((question) => (
      <li key={question}>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onAsk(question)}
          className="flex min-h-[48px] w-full items-center justify-between gap-3 py-2.5 text-left text-sm text-white/90 hover:text-white disabled:opacity-60"
        >
          {question}
          <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-white/50" />
        </button>
      </li>
    ))}
  </ul>
);

const AskForm: React.FC<{ isBusy: boolean; onAsk: (q: string) => void; onStop: () => void }> = ({
  isBusy,
  onAsk,
  onStop,
}) => {
  const [line, setLine] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = field.current!;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [line]);

  const submit = () => {
    if (!line.trim() || isBusy) return;
    onAsk(line);
    setLine('');
    // On a phone the keyboard would cover the answer.
    if (window.matchMedia('(pointer: coarse)').matches) field.current?.blur();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="sticky bottom-[64px] z-20 -mx-4 mt-auto border-t border-white/10 bg-black px-4 py-3"
    >
      <div className="flex items-end gap-1.5 rounded-2xl border border-white/20 bg-coal p-1 focus-within:border-lime/70">
        <label htmlFor="pertanyaan" className="sr-only">
          Pertanyaan
        </label>
        <textarea
          id="pertanyaan"
          ref={field}
          rows={1}
          maxLength={1000}
          value={line}
          enterKeyHint="send"
          placeholder="Tanya stok atau belanja"
          onChange={(e) => setLine(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          className="max-h-32 min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-base leading-6 text-white placeholder:text-white/60 focus:outline-none"
        />
        {isBusy ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Hentikan"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
          >
            <Square aria-hidden="true" className="h-4 w-4 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!line.trim()}
            aria-label="Kirim pertanyaan"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime text-black transition-colors hover:bg-lime/85 disabled:bg-white/10 disabled:text-white/50"
          >
            <ArrowUp aria-hidden="true" className="h-5 w-5" />
          </button>
        )}
      </div>
    </form>
  );
};

export const AssistantTab: React.FC<AssistantTabProps> = ({
  business,
  exchanges,
  usedCardIds,
  onAsk,
  onStop,
  onReset,
  onAccept,
  onOpenOrders,
}) => {
  const brief = useMemo(() => stallBrief(business), [business]);
  const questions = useMemo(
    () => suggestQuestions(business, exchanges.map((exchange) => exchange.question)),
    [business, exchanges]
  );
  const latest = useRef<HTMLElement>(null);
  const isFirstView = useRef(true);
  const isBusy = exchanges.at(-1)?.status === 'working';
  const hasStarted = exchanges.length > 0;

  // A new question moves to the top, so its answer is read from the start.
  useEffect(() => {
    const smooth =
      !isFirstView.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    isFirstView.current = false;
    if (latest.current) latest.current.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    else window.scrollTo(0, 0);
  }, [exchanges.length]);

  const isShort = brief.covered < brief.target;
  const mustShop = isShort && (brief.drafts?.covered ?? 0) < brief.target;
  const [shopping, ...others] = questions;

  return (
    <div className="flex flex-1 flex-col">
      <section aria-labelledby="stok-besok" className="space-y-5 pb-6">
        <div className="space-y-2">
          <h2
            id="stok-besok"
            className="text-[27px] font-semibold leading-[1.15] tracking-tight text-white [text-wrap:balance]"
          >
            {headline(brief)}
          </h2>
          <p className="text-[15px] leading-relaxed text-white/75">{consequence(brief)}</p>
        </div>
        <PortionRuler brief={brief} isBusy={isBusy} onAsk={onAsk} />
        {!hasStarted && (
          <div className="space-y-2">
            {isShort && (
              <button
                type="button"
                onClick={mustShop ? () => onAsk(shopping) : onOpenOrders}
                className="min-h-[48px] w-full rounded-xl bg-lime text-[15px] font-semibold text-black transition-colors hover:bg-lime/85"
              >
                {mustShop ? shopping : 'Setujui draf di Pesanan'}
              </button>
            )}
            <Questions questions={(mustShop ? others : questions).slice(0, 4)} isBusy={isBusy} onAsk={onAsk} />
          </div>
        )}
      </section>

      {hasStarted && (
        <div role="log" aria-label="Percakapan" className="space-y-8 border-t border-white/10 pt-6">
          {exchanges.map((exchange, i) => {
            const isLatest = i === exchanges.length - 1;
            return (
              <article
                key={exchange.id}
                ref={isLatest ? latest : undefined}
                className={`scroll-mt-[84px] space-y-4 ${isLatest ? 'min-h-[calc(100dvh-232px)] pb-4' : ''}`}
              >
                <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md border border-white/15 bg-coal px-4 py-2.5 text-[15px] text-white">
                  {exchange.question}
                </p>

                {exchange.status === 'working' && (
                  <div className="space-y-2">
                    <StepList steps={exchange.steps} />
                    <p role="status" className="animate-pulse text-[13px] text-white/75">
                      Sedang menghitung
                    </p>
                  </div>
                )}
                {exchange.status === 'stopped' && (
                  <p className="text-[13px] text-white/65">Dihentikan sebelum ada jawaban.</p>
                )}

                {exchange.text && <AnswerText text={exchange.text} />}
                {exchange.unverified.length > 0 && (
                  <p className="flex gap-2 rounded-xl border border-white/25 p-3 text-[13px] text-white">
                    <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    Cek dulu {exchange.unverified.join(', ')}. Angka itu tidak ada di hitungan aplikasi.
                  </p>
                )}
                {exchange.cards.map((card) => (
                  <ProposalCard
                    key={card.id}
                    proposal={card}
                    business={business}
                    isUsed={usedCardIds.includes(card.id)}
                    isBusy={isBusy}
                    onAccept={onAccept}
                    onRecalculate={() => onAsk(exchange.question)}
                    onOpenOrders={onOpenOrders}
                  />
                ))}
                <Origin exchange={exchange} />

                {isLatest && !isBusy && (
                  <div className="border-t border-white/10 pt-1">
                    <Questions questions={questions.slice(0, 3)} isBusy={isBusy} onAsk={onAsk} />
                    <button
                      type="button"
                      onClick={onReset}
                      className="min-h-[44px] text-[13px] text-white/65 underline underline-offset-4 hover:text-white"
                    >
                      Hapus percakapan
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <AskForm isBusy={isBusy} onAsk={onAsk} onStop={onStop} />
    </div>
  );
};
