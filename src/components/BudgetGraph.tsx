import React, { useId } from 'react';
import type { BudgetCurve, PurchasePlan } from '../ai/purchasePlan';
import { shoppingTitle } from '../ai/suggestions';
import { profitWords, rupiah } from '../ai/wording';
import { GraphKey } from './SuggestionParts';

interface BudgetGraphProps {
  curve: BudgetCurve;
  target: number;
  budget: number;
  /** What this budget really buys. */
  plan: PurchasePlan;
  onChange: (budget: number) => void;
}

/** The amounts worth knowing by name, from low to high. */
function namedAmounts({ breakEven, everything, withSpare }: BudgetCurve, target: number) {
  return [
    { name: 'Balik modal', amount: breakEven },
    { name: `${target} porsi`, amount: everything },
    { name: '+ cadangan', amount: withSpare > everything ? withSpare : null },
  ].flatMap(({ name, amount }) => (amount === null ? [] : [{ name, amount }]));
}

/** Round amounts for the slider to stop at: far enough apart for a finger to hit each of them. */
const stepFor = (most: number) => [1_000, 5_000, 10_000, 50_000].find((step) => most / step <= 30) ?? 100_000;

/** Money for shopping from left to right, what tomorrow earns from bottom to top. */
export const BudgetGraph: React.FC<BudgetGraphProps> = ({ curve, target, budget, plan, onChange }) => {
  const id = useId();
  const { points, breakEven, withSpare } = curve;
  const named = namedAmounts(curve, target);
  const step = stepFor(withSpare);
  const stops = [
    ...named.map((n) => n.amount),
    ...Array.from({ length: Math.floor(withSpare / step) + 1 }, (_, i) => i * step),
  ].sort((a, b) => a - b);

  const top = Math.max(0, ...points.map((p) => p.dayProfit));
  const bottom = Math.min(0, ...points.map((p) => p.dayProfit));
  const x = (amount: number) => (amount / withSpare) * 100;
  const y = (profit: number) => ((top - profit) / (top - bottom)) * 100;
  const zero = y(0);
  const line = points.map((p) => `${x(p.budget).toFixed(2)} ${y(p.dayProfit).toFixed(2)}`).join('L');

  const chosen = { x: x(budget), y: y(plan.dayProfitAfter) };
  const { stallCoveredAfter: portions, dayProfitAfter } = plan;

  const drag = (raw: number) =>
    onChange(stops.reduce((best, stop) => (Math.abs(stop - raw) < Math.abs(best - raw) ? stop : best)));
  const nudge = (event: React.KeyboardEvent) => {
    const isUp = event.key === 'ArrowRight' || event.key === 'ArrowUp';
    if (!isUp && event.key !== 'ArrowLeft' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const next = isUp ? stops.find((stop) => stop > budget) : stops.filter((stop) => stop < budget).at(-1);
    if (next !== undefined) onChange(next);
  };

  return (
    <figure>
      <p className="flex items-center gap-2 pb-2 text-[15px] font-semibold text-white">
        <span aria-hidden="true" className="h-3 w-3 rounded-full bg-lime" />
        Besok {profitWords(dayProfitAfter)}
      </p>
      <GraphKey
        entries={[
          { look: 'lossArea', name: 'Rugi' },
          { look: 'profitArea', name: 'Untung' },
          { look: 'breakEven', name: 'Balik modal' },
        ]}
      />
      {/* The plot starts and ends where the middle of the slider's knob can go. */}
      <div className="mx-3.5 pb-1 pt-4">
        <div
          role="img"
          aria-label={`Grafik modal belanja dan hasil besok: tanpa belanja ${profitWords(points[0].dayProfit)}${
            breakEven === null ? '' : `, balik modal mulai ${rupiah(breakEven)}`
          }, dengan ${rupiah(curve.everything)} ${profitWords(points.at(-1)!.dayProfit)}.`}
          className="relative h-36"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
          >
            <clipPath id={`${id}-untung`}>
              <rect width="100" height={zero} />
            </clipPath>
            <clipPath id={`${id}-rugi`}>
              <rect y={zero} width="100" height={100 - zero} />
            </clipPath>
            <path d={`M0 ${zero}L${line}L100 ${zero}Z`} clipPath={`url(#${id}-untung)`} className="fill-mint/35" />
            <path d={`M0 ${zero}L${line}L100 ${zero}Z`} clipPath={`url(#${id}-rugi)`} className="fill-rose-500/40" />
            <path
              d={`M${line}`}
              fill="none"
              stroke="#fff"
              strokeWidth="2"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          {/* The same dashed line as in the other graphs, only lying down. */}
          <span
            aria-hidden="true"
            className="absolute inset-x-0 border-t-[1.5px] border-dashed border-white/60"
            style={{ top: `${zero}%` }}
          />

          {/* What the slider points at. */}
          <span
            aria-hidden="true"
            className="absolute -bottom-3 w-0.5 -translate-x-1/2 bg-lime"
            style={{ left: `${chosen.x}%`, top: `${chosen.y}%` }}
          />
          <span
            aria-hidden="true"
            className="absolute z-20 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-lime ring-2 ring-coal"
            style={{ left: `${chosen.x}%`, top: `${chosen.y}%` }}
          />
        </div>
      </div>

      <input
        type="range"
        min={0}
        max={withSpare}
        step="any"
        value={budget}
        onChange={(event) => drag(event.target.valueAsNumber)}
        onKeyDown={nudge}
        aria-label="Modal belanja"
        aria-valuetext={`${shoppingTitle(plan.total, portions)}, besok ${profitWords(dayProfitAfter)}`}
        className="budget-slider"
      />

      <div role="group" aria-label="Pilihan modal" className="flex flex-wrap gap-2 pt-1">
        {named.map(({ name, amount }) => (
          <button
            key={name}
            type="button"
            aria-pressed={budget === amount}
            onClick={() => onChange(amount)}
            className={`min-h-[52px] min-w-[92px] flex-1 rounded-xl border px-1.5 text-[13px] leading-tight ${
              budget === amount
                ? 'border-white bg-white/10 text-white'
                : 'border-white/20 text-white/80 hover:bg-white/5'
            }`}
          >
            <span className="block font-semibold">{name}</span>
            <span className="block pt-0.5 text-xs text-white/75">{rupiah(amount)}</span>
          </button>
        ))}
      </div>
    </figure>
  );
};
