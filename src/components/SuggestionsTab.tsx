import React, { useMemo, useRef, useState } from 'react';
import { stallBrief, type StallBrief } from '../ai/brief';
import type { AiState, Business } from '../ai/business';
import { priceProposal, type Proposal } from '../ai/proposals';
import { budgetCurve } from '../ai/purchasePlan';
import { suggestionsFor, type Suggestion } from '../ai/suggestions';
import { dayWithoutShopping, profitWords, shortageSentences } from '../ai/wording';
import { BuySection } from './BuySection';
import { GeminiSection } from './GeminiSection';
import { LimitBars } from './LimitBars';
import { PortionLine, PortionRuler } from './PortionRuler';
import { PriceSection } from './PriceSection';
import { ActionButton, Stepper, SuggestionHead, TextButton } from './SuggestionParts';

/** Few owners know tomorrow better than to the nearest ten. */
const PORTION_STEP = 10;

function headline({ target, covered, stops }: StallBrief): string {
  if (covered >= target) return `Stok cukup untuk semua ${target} porsi besok`;
  const gone = stops.filter((stop) => stop.endsDay && stop.afterPortions === 0);
  if (gone.length) {
    return `${gone.length > 1 ? `${gone.length} bahan` : gone[0].name} habis, besok belum bisa jualan`;
  }
  return `Stok cukup untuk ${covered} dari ${target} porsi besok`;
}

function consequence(brief: StallBrief): string {
  const { target, covered, profitAsIs, profitAtTarget } = brief;
  if (covered >= target) return `Kalau semua terjual, besok ${profitWords(profitAtTarget)}.`;
  const withoutShopping = dayWithoutShopping({ covered, dayProfit: profitAsIs, profitAtTarget });
  return covered > 0 ? `${shortageSentences(brief).join(' ')} ${withoutShopping}` : withoutShopping;
}

const isToDo = (suggestion: Suggestion) =>
  suggestion.kind === 'buy' ||
  suggestion.kind === 'approve' ||
  (suggestion.kind === 'prices' && Object.keys(suggestion.prices).length > 0);

interface SuggestionsTabProps {
  state: AiState;
  business: Business;
  onAccept: (proposal: Proposal) => void;
  onPortionsChange: (portions: number) => void;
  onOpenOrders: () => void;
}

/** What the app suggests for tomorrow, each with the graph it rests on. */
export const SuggestionsTab: React.FC<SuggestionsTabProps> = ({
  state,
  business,
  onAccept,
  onPortionsChange,
  onOpenOrders,
}) => {
  const brief = useMemo(() => stallBrief(business), [business]);
  const suggestions = useMemo(() => suggestionsFor(business), [business]);
  const main = suggestions.find(isToDo);
  const [isChangingDrafts, setIsChangingDrafts] = useState(false);
  const [earlierPrices, setEarlierPrices] = useState<Record<string, number>>({});
  const suggestionList = useRef<HTMLDivElement>(null);
  const pricesAt = suggestions.findIndex((suggestion) => suggestion.kind === 'prices');

  /** The tapped button is gone after a change, so bring what took its place into view. */
  const apply = (proposal: Proposal) => {
    setIsChangingDrafts(false);
    onAccept(proposal);
    requestAnimationFrame(() => {
      const section = suggestionList.current?.children[proposal.kind === 'orders' ? 0 : pricesAt];
      section?.scrollIntoView({ block: 'nearest' });
      section?.querySelector('h3')?.focus({ preventScroll: true });
    });
  };
  const accept = (proposal: Proposal) => {
    if (proposal.kind === 'menu_price') {
      const from = Object.fromEntries(proposal.changes.map((change) => [change.menuId, change.from]));
      setEarlierPrices({ ...from, ...earlierPrices });
    }
    apply(proposal);
  };
  const undoPrices = () => {
    const proposal = priceProposal(business, earlierPrices);
    setEarlierPrices({});
    if (proposal) apply(proposal);
  };

  const content = (suggestion: Suggestion) => {
    const isMain = suggestion === main;
    switch (suggestion.kind) {
      case 'buy':
        return (
          <BuySection
            business={business}
            curve={suggestion.curve}
            reason={suggestion.reason}
            isMain={isMain}
            onAccept={accept}
          />
        );
      case 'approve':
        if (isChangingDrafts) {
          return (
            <BuySection
              business={business}
              curve={budgetCurve(business)}
              reason="Pilih modal lain. Draf yang menunggu diganti dengan belanjaan yang baru."
              isMain={isMain}
              onAccept={accept}
            />
          );
        }
        return (
          <>
            <SuggestionHead title={suggestion.title} reason={suggestion.reason} />
            <PortionLine
              before={suggestion.before}
              after={suggestion.after}
              target={suggestion.target}
              targetName="Besok"
              breakEven={brief.breakEven}
            />
            <div>
              <ActionButton isMain={isMain} onClick={onOpenOrders}>
                Buka Pesanan
              </ActionButton>
              <TextButton onClick={() => setIsChangingDrafts(true)}>Ubah modal belanja</TextButton>
            </div>
          </>
        );
      case 'prices':
        return (
          <PriceSection
            // Starts afresh when the prices or the suggestion change.
            key={JSON.stringify([suggestion.prices, business.province.menus.map((menu) => menu.sellingPrice)])}
            business={business}
            suggestion={suggestion}
            isMain={isMain}
            earlier={earlierPrices}
            onAccept={accept}
            onUndo={undoPrices}
          />
        );
      case 'limits':
        return (
          <>
            <SuggestionHead title={suggestion.title} reason={suggestion.reason} />
            <LimitBars limits={suggestion.limits} />
          </>
        );
    }
  };

  return (
    <div className="pb-6">
      <section className="space-y-4 pb-7">
        <h2 className="text-balance text-[27px] font-semibold leading-[1.15] tracking-tight text-white">
          {headline(brief)}
        </h2>
        <p className="text-[15px] leading-relaxed text-white/80">{consequence(brief)}</p>
        <PortionRuler brief={brief} business={business} />
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] leading-snug text-white/85">Besok lebih ramai atau lebih sepi?</p>
          <Stepper
            what="porsi besok"
            value={`${brief.target} porsi`}
            canGoDown={brief.target > PORTION_STEP}
            onStep={(direction) => onPortionsChange(brief.target + direction * PORTION_STEP)}
          />
        </div>
      </section>

      <div ref={suggestionList} className="divide-y divide-white/10">
        {suggestions.map((suggestion) =>
          suggestion === main ? (
            <section
              key={suggestion.kind}
              className="mb-7 scroll-mb-36 scroll-mt-24 space-y-4 rounded-2xl border border-lime/40 bg-coal p-4"
            >
              {content(suggestion)}
            </section>
          ) : (
            <section key={suggestion.kind} className="scroll-mb-28 scroll-mt-20 space-y-4 py-7">
              {content(suggestion)}
            </section>
          )
        )}
        <section className="space-y-4 pt-7">
          <GeminiSection state={state} business={business} onAccept={accept} />
        </section>
      </div>
    </div>
  );
};
