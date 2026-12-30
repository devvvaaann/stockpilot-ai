import React from 'react';
import type { DrawnSuggestion } from '../ai/askGemini';
import type { AiState, Business } from '../ai/business';
import { tomorrowPortions } from '../ai/coverage';
import { profitOf } from '../ai/profit';
import type { Proposal } from '../ai/proposals';
import type { Calculation } from '../ai/tools';
import { useGemini } from '../ai/useGemini';
import { ShoppingList } from './BuySection';
import { PortionLine, SupplierList } from './PortionRuler';
import { PriceBars } from './PriceSection';
import { ProfitBars } from './ProfitBars';
import { ActionButton, TextButton } from './SuggestionParts';

/** Draws the calculation that a suggestion rests on. The numbers are always the app's own. */
const CalculationGraph: React.FC<{ calculation: Calculation; business: Business }> = ({
  calculation,
  business,
}) => {
  const tomorrow = tomorrowPortions(business.ingredients);
  const breakEven = profitOf(business).bepPortions;
  switch (calculation.tool) {
    case 'check_stock': {
      const { covered, target } = calculation.result;
      return (
        <PortionLine
          before={covered}
          after={covered}
          target={target}
          targetName={target === tomorrow ? 'Besok' : 'Target'}
          breakEven={breakEven}
        />
      );
    }
    case 'plan_purchase': {
      const { stallCoveredBefore, stallCoveredAfter, target, orders, total, inDrafts } = calculation.result;
      return (
        <div>
          <PortionLine
            before={stallCoveredBefore}
            after={stallCoveredAfter}
            target={target}
            targetName={target === tomorrow ? 'Besok' : 'Target'}
            breakEven={breakEven}
          />
          {inDrafts.length > 0 && (
            <p className="pt-1 text-xs text-white/65">Dihitung bersama draf yang masih menunggu di Pesanan.</p>
          )}
          {orders.length > 0 && <ShoppingList orders={orders} total={total} />}
        </div>
      );
    }
    case 'compare_suppliers':
      return <SupplierList comparison={calculation.result} />;
    case 'simulate_profit': {
      const { before, after, changes } = calculation.result;
      return (
        <ProfitBars
          caption={changes.join('. ')}
          days={[
            { name: 'Sekarang', profit: before.dailyProfit },
            { name: 'Kalau begitu', profit: after.dailyProfit },
          ]}
        />
      );
    }
    case 'recommend_menu_price':
      return (
        <PriceBars
          dishes={calculation.result.advice.map(({ menuId, name, hpp, currentPrice, suggestedPrice }) => ({
            menuId,
            name,
            cost: hpp,
            price: currentPrice,
            newPrice: suggestedPrice,
          }))}
        />
      );
  }
};

const ACTIONS: Record<Proposal['kind'], string> = {
  orders: 'Masukkan ke Pesanan',
  menu_price: 'Pakai harga ini',
};

const GeminiSuggestion: React.FC<{
  suggestion: DrawnSuggestion;
  business: Business;
  onAccept: (proposal: Proposal) => void;
}> = ({ suggestion: { title, reason, calculation }, business, onAccept }) => {
  const { proposal } = calculation;
  return (
    <li className="space-y-4 py-5 first:pt-0 last:pb-0">
      <div className="space-y-1.5">
        <h4 className="text-balance text-[17px] font-semibold leading-snug text-white">{title}</h4>
        <p className="text-[15px] leading-relaxed text-white/80">{reason}</p>
      </div>
      <CalculationGraph calculation={calculation} business={business} />
      {proposal && (
        <ActionButton isMain={false} onClick={() => onAccept(proposal)}>
          {ACTIONS[proposal.kind]}
        </ActionButton>
      )}
    </li>
  );
};

interface GeminiSectionProps {
  state: AiState;
  business: Business;
  onAccept: (proposal: Proposal) => void;
}

/** What Gemini adds to the app's own suggestions, or one line saying why there is nothing. */
export const GeminiSection: React.FC<GeminiSectionProps> = ({ state, business, onAccept }) => {
  const { answer, isOutdated, askAgain } = useGemini(state);

  if (answer?.status === 'off') {
    return (
      <p className="text-[13px] leading-relaxed text-white/65">
        Semua saran di sini dihitung aplikasi dari stok, resep, dan harga warung. Gemini belum tersambung.
      </p>
    );
  }

  let line: string | null = null;
  let again: string | null = null;
  if (isOutdated) {
    line = 'Angka warung sudah berubah sejak Gemini terakhir ditanya.';
    again = 'Minta saran baru';
  } else if (!answer) {
    line = 'Gemini sedang mencari saran lain…';
  } else if (answer.status === 'failed') {
    line = 'Gemini belum bisa dihubungi. Saran di atas tetap bisa dipakai.';
    again = 'Coba lagi';
  } else if (answer.status === 'limit') {
    line = 'Jatah Gemini untuk jam ini sudah habis. Saran di atas tetap bisa dipakai.';
  } else if (!answer.suggestions.length) {
    line = 'Gemini tidak menemukan saran lain untuk besok.';
  }

  return (
    <>
      <h3 className="text-xl font-semibold leading-snug text-white">Saran lain dari Gemini</h3>
      <div role="status">{line && <p className="text-[15px] leading-relaxed text-white/80">{line}</p>}</div>
      {again && <TextButton onClick={askAgain}>{again}</TextButton>}
      {!isOutdated && answer && answer.suggestions.length > 0 && (
        <ul className="divide-y divide-white/10">
          {answer.suggestions.map((suggestion) => (
            <GeminiSuggestion
              key={suggestion.title}
              suggestion={suggestion}
              business={business}
              onAccept={onAccept}
            />
          ))}
        </ul>
      )}
    </>
  );
};
