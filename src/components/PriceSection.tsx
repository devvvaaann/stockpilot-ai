import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Business } from '../ai/business';
import { tomorrowPortions } from '../ai/coverage';
import { PRICE_STEP, tryMenuPrices, type DishTrial } from '../ai/profit';
import { priceProposal, type MenuPriceProposal } from '../ai/proposals';
import type { PriceSuggestion } from '../ai/suggestions';
import { profitWords, rupiah } from '../ai/wording';
import { ProfitBars } from './ProfitBars';
import { ActionButton, GraphKey, Stepper, SuggestionHead, TextButton } from './SuggestionParts';

type Dish = Pick<DishTrial, 'menuId' | 'name' | 'cost' | 'price' | 'newPrice'>;

/** The end of the common scale: every price, and every cost above a price, has to fit. */
const scaleOf = (dishes: Dish[]) => Math.max(...dishes.flatMap((d) => [d.price, d.newPrice, d.cost]));

/** The selling price from Rp0: first what the ingredients cost, then what is left. */
const PriceBar: React.FC<{ dish: Dish; scale: number }> = ({ dish: { cost, newPrice }, scale }) => {
  const width = (rupiahs: number) => ({ width: `${(rupiahs / scale) * 100}%` });
  return (
    <span aria-hidden="true" className="flex h-2.5 gap-0.5">
      <span className="bg-white/60 transition-[width] duration-300" style={width(Math.min(cost, newPrice))} />
      <span
        className={`rounded-r transition-[width] duration-300 ${newPrice < cost ? 'bg-rose-500' : 'bg-mint'}`}
        style={width(Math.abs(newPrice - cost))}
      />
    </span>
  );
};

const DishLine: React.FC<{ dish: Dish; scale: number; end?: React.ReactNode }> = ({ dish, scale, end }) => {
  const { name, cost, price, newPrice } = dish;
  return (
    <>
      <span className="flex items-baseline justify-between gap-3 pb-1 text-[13px]">
        <span className="min-w-0 text-white/85">{name}</span>
        <span className="flex shrink-0 items-center gap-1.5 font-semibold tabular-nums text-white">
          {newPrice !== price && <span className="font-normal text-white/65">{rupiah(price)} jadi</span>}
          {rupiah(newPrice)}
          {end}
        </span>
      </span>
      <PriceBar dish={dish} scale={scale} />
      <span className="block pt-1 text-xs text-white/75">
        modal {rupiah(cost)}, {profitWords(newPrice - cost)}
      </span>
    </>
  );
};

const PriceKey: React.FC = () => (
  <GraphKey
    entries={[
      { look: 'cost', name: 'Modal bahan' },
      { look: 'profit', name: 'Untung per porsi' },
    ]}
  />
);

/** Dishes with a price now and another price, for a suggestion that is not tried out here. */
export const PriceBars: React.FC<{ dishes: Dish[] }> = ({ dishes }) => (
  <figure className="space-y-2">
    <PriceKey />
    <ul className="space-y-3">
      {dishes.map((dish) => (
        <li key={dish.menuId}>
          <DishLine dish={dish} scale={scaleOf(dishes)} />
        </li>
      ))}
    </ul>
  </figure>
);

/** What it takes for another price to be worth it. */
function enoughWords({ cost, price, newPrice, portions, enoughPortions }: DishTrial): string {
  if (enoughPortions === null) return 'Di harga ini tiap porsi dijual rugi.';
  if (newPrice === price) return `Biasanya laku ${portions} porsi.`;
  if (price <= cost) return 'Dengan harga lama tiap porsi dijual rugi.';
  return newPrice > price
    ? `Masih lebih untung dari sekarang asal laku minimal ${enoughPortions} dari ${portions} porsi.`
    : `Supaya untungnya sama seperti sekarang, harus laku ${enoughPortions} porsi. Biasanya ${portions}.`;
}

interface PriceSectionProps {
  business: Business;
  suggestion: PriceSuggestion;
  isMain: boolean;
  /** Prices from before the owner changed them on this screen, by menu id. */
  earlier: Record<string, number>;
  onAccept: (proposal: MenuPriceProposal) => void;
  onUndo: () => void;
}

/** Selling prices to try out. Nothing changes until the owner taps the button. */
export const PriceSection: React.FC<PriceSectionProps> = ({
  business,
  suggestion,
  isMain,
  earlier,
  onAccept,
  onUndo,
}) => {
  const [prices, setPrices] = useState(suggestion.prices);
  const [openId, setOpenId] = useState<string | null>(Object.keys(suggestion.prices)[0] ?? null);
  const target = tomorrowPortions(business.ingredients);
  const { dishes, profitNow, profitThen } = tryMenuPrices(business, prices, target);
  const proposal = priceProposal(business, prices);
  const undone = priceProposal(business, earlier);

  return (
    <>
      <SuggestionHead title={suggestion.title} reason={suggestion.reason} />
      <figure>
        <PriceKey />
        <ul className="mt-1 divide-y divide-white/10">
          {dishes.map((dish) => {
            const isOpen = openId === dish.menuId;
            return (
              <li key={dish.menuId}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? null : dish.menuId)}
                  className="block w-full py-3 text-left"
                >
                  <DishLine
                    dish={dish}
                    scale={scaleOf(dishes)}
                    end={
                      <ChevronDown
                        aria-hidden="true"
                        className={`h-4 w-4 text-white/65 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                      />
                    }
                  />
                </button>
                {isOpen && (
                  <div className="space-y-2 pb-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[13px] text-white/85">Coba harga lain</span>
                      <Stepper
                        what={`harga ${dish.name}`}
                        value={rupiah(dish.newPrice)}
                        canGoDown={dish.newPrice > PRICE_STEP}
                        onStep={(direction) =>
                          setPrices((tried) => ({
                            ...tried,
                            [dish.menuId]: (tried[dish.menuId] ?? dish.price) + direction * PRICE_STEP,
                          }))
                        }
                      />
                    </div>
                    <p className="text-[13px] leading-relaxed text-white/80">{enoughWords(dish)}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </figure>

      {proposal && (
        <>
          <ProfitBars
            caption={`Hasil besok kalau tetap laku ${target} porsi`}
            days={[
              { name: 'Harga sekarang', profit: profitNow },
              { name: 'Harga baru', profit: profitThen },
            ]}
          />
          <div>
            <ActionButton isMain={isMain} onClick={() => onAccept(proposal)}>
              Pakai harga ini
            </ActionButton>
            <p className="pt-2 text-xs text-white/65">Harga di menu baru berubah setelah tombol ini ditekan.</p>
          </div>
        </>
      )}
      {undone && !proposal && (
        <TextButton onClick={onUndo}>
          {undone.changes.length > 1
            ? 'Kembalikan harga lama'
            : `Kembalikan ${undone.changes[0].name} ke ${rupiah(undone.changes[0].to)}`}
        </TextButton>
      )}
    </>
  );
};
