import React from 'react';
import type { PriceLimit } from '../ai/profit';
import { listNames, rupiah } from '../ai/wording';

/** The ingredients closest to their limit are the ones to watch at the market. */
const SHOWN = 4;

/** Today's price of each ingredient, on its way to the price at which the day earns nothing. */
export const LimitBars: React.FC<{ limits: PriceLimit[] }> = ({ limits }) => {
  const others = limits.slice(SHOWN);
  return (
    <figure>
      <figcaption className="flex justify-between text-xs text-white/75">
        <span>Harga sekarang</span>
        <span>Balik modal di harga</span>
      </figcaption>
      <ul className="mt-1 border-r-[1.5px] border-dashed border-white/60">
        {limits.slice(0, SHOWN).map((limit, i) => (
          <li key={limit.ingredientId} className="py-1.5">
            <p className="flex items-baseline justify-between gap-3 pb-1 pr-2 text-[13px]">
              <span className={i === 0 ? 'font-semibold text-white' : 'text-white/85'}>
                {limit.name} <span className="font-normal text-white/65">{rupiah(limit.price)}</span>
              </span>
              <span className={`shrink-0 tabular-nums ${i === 0 ? 'font-semibold text-white' : 'text-white/85'}`}>
                {rupiah(limit.maxPrice)}
              </span>
            </p>
            <span
              aria-hidden="true"
              className={`block h-2.5 rounded-r ${i === 0 ? 'bg-lime' : 'bg-white/60'}`}
              style={{ width: `${(limit.price / limit.maxPrice) * 100}%` }}
            />
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <p className="pt-2 text-xs text-white/65">
          {listNames(others.map((limit) => limit.name))} masih lebih jauh dari batasnya.
        </p>
      )}
    </figure>
  );
};
