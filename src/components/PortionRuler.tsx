import React, { useState } from 'react';
import type { StallBrief } from '../ai/brief';
import type { Business } from '../ai/business';
import { compareSuppliers, type SupplierComparison } from '../ai/suppliers';
import { amount, listNames, rupiah } from '../ai/wording';
import { Mark, MarkName } from './SuggestionParts';

/** Where a number of portions sits on a ruler that runs a bit past the portions needed. */
function positionOn(target: number, breakEven: number | null) {
  const end = Math.max(target, breakEven !== null && breakEven < target * 1.6 ? breakEven : 0) * 1.25;
  return (portions: number) => Math.min(100, (portions / end) * 100);
}

/** Solid for what is there, dimmed for what is still on its way. */
const Bar: React.FC<{ from: number; to: number; strong: boolean }> = ({ from, to, strong }) => (
  <span aria-hidden="true" className="flex h-2.5 gap-0.5">
    <span
      className={`transition-[width] duration-500 ${from < 100 ? 'rounded-r' : ''} ${
        strong ? 'bg-lime' : 'bg-white/60'
      }`}
      style={{ width: `${from}%` }}
    />
    {to > from && (
      <span
        className={`transition-[width] duration-500 ${to < 100 ? 'rounded-r' : ''} ${
          strong ? 'bg-lime/40' : 'bg-white/[0.38]'
        }`}
        style={{ width: `${to - from}%` }}
      />
    )}
  </span>
);

/** What an ingredient costs at each supplier with delivery, the cheapest first. */
export const SupplierList: React.FC<{ comparison: SupplierComparison }> = ({ comparison }) => {
  const { name, qty, unit, offers } = comparison;
  return (
    <div className="text-[13px]">
      <p className="text-white/75">
        Harga {amount(qty, unit)} {name}, sudah dengan ongkir
      </p>
      <ol className="mt-1 divide-y divide-white/10">
        {offers.map((offer, i) => (
          <li key={offer.supplierId} className="flex items-baseline justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className={i === 0 ? 'font-semibold text-white' : 'text-white/85'}>{offer.name}</span>
              <span className="block text-xs text-white/65">
                {offer.city}
                {offer.availability === 'Terbatas' && ', stok terbatas'}
              </span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <span className={i === 0 ? 'font-semibold text-white' : 'text-white/85'}>{rupiah(offer.total)}</span>
              <span className="block text-xs text-white/65">
                {i === 0
                  ? 'paling murah'
                  : offer.extraCost >= 0
                    ? `lebih mahal ${rupiah(offer.extraCost)}`
                    : `lebih murah ${rupiah(-offer.extraCost)}`}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
};

/** Every ingredient measured in portions. Lime marks what runs out and stops sales tomorrow. */
export const PortionRuler: React.FC<{ brief: StallBrief; business: Business }> = ({ brief, business }) => {
  const [openId, setOpenId] = useState<string | null>(null);
  const { target, breakEven, rows, stops, drafts } = brief;
  const at = positionOn(target, breakEven);
  const breakEvenAt = breakEven !== null && at(breakEven) < 100 ? at(breakEven) : null;

  return (
    <figure>
      <figcaption className="relative h-5 text-xs text-white/75">
        Stok dalam porsi
        <MarkName at={at(target)}>Besok {target}</MarkName>
      </figcaption>

      <div className="relative border-l border-white/30">
        <Mark at={at(target)} />
        {breakEvenAt !== null && <Mark at={breakEvenAt} />}
        <ul>
          {rows.map((row) => {
            const isOpen = openId === row.ingredientId;
            const isStop = stops.some((stop) => stop.ingredientId === row.ingredientId);
            const { onlyFor } = row;
            return (
              <li key={row.ingredientId}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? null : row.ingredientId)}
                  className="group block min-h-[44px] w-full py-1.5 text-left hover:bg-coal"
                >
                  <span
                    className={`flex items-baseline justify-between pb-1 pl-2 text-[13px] ${
                      isStop ? 'font-semibold text-white' : 'text-white/85'
                    }`}
                  >
                    {/* Their own black ground keeps the dashed lines from crossing the words. */}
                    <span className="relative z-20 bg-black pr-1 group-hover:bg-coal">{row.name}</span>
                    <span className="relative z-20 bg-black pl-1 tabular-nums group-hover:bg-coal">
                      {onlyFor ? onlyFor.covers : row.coversPortions}
                      <span className="sr-only"> porsi</span>
                      {onlyFor && <span className="font-normal text-white/65">, perlu {onlyFor.wanted}</span>}
                    </span>
                  </span>
                  <Bar from={at(row.coversPortions)} to={at(row.coversWithDrafts)} strong={isStop} />
                </button>
                {isOpen && (
                  <div className="relative z-20 space-y-3 bg-black pb-3 pl-2">
                    <p className="text-[13px] leading-relaxed text-white/75">
                      {onlyFor && `Hanya dipakai di ${listNames(onlyFor.menus)}. `}
                      Sisa {amount(row.stock, row.unit)}
                      {row.shortQty > 0 ? `, kurang ${amount(row.shortQty, row.unit)}` : ', cukup'} untuk{' '}
                      {onlyFor ? onlyFor.wanted : target} porsi besok.
                      {row.inDrafts > 0 && ` Di draf pesanan ada ${amount(row.inDrafts, row.unit)}.`}
                    </p>
                    <SupplierList
                      comparison={compareSuppliers(business, row.ingredientId, row.shortQty || undefined)}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="relative h-5 pt-1">
        {breakEvenAt !== null && <MarkName at={breakEvenAt}>Balik modal {breakEven}</MarkName>}
      </div>
      {drafts && (
        <p className="pt-1 text-xs text-white/65">Bagian yang redup masih di draf pesanan.</p>
      )}
    </figure>
  );
};

/** One line of the same ruler: how far the stock or a purchase brings the stall. */
export const PortionLine: React.FC<{
  before: number;
  after: number;
  target: number;
  targetName: string;
  breakEven: number | null;
}> = ({ before, after, target, targetName, breakEven }) => {
  const at = positionOn(target, breakEven);
  const breakEvenAt = breakEven !== null && at(breakEven) < 100 ? at(breakEven) : null;
  return (
    <figure>
      <figcaption className="relative h-5 text-[13px] text-white">
        {after > before ? `${before} jadi ${after} porsi` : `${after} porsi`}
        <MarkName at={at(target)}>
          {targetName} {target}
        </MarkName>
      </figcaption>
      <div className="relative border-l border-white/30 py-1">
        <Mark at={at(target)} />
        {breakEvenAt !== null && <Mark at={breakEvenAt} />}
        <Bar from={at(before)} to={at(after)} strong />
      </div>
      {breakEvenAt !== null && (
        <div className="relative h-5 pt-1">
          <MarkName at={breakEvenAt}>Balik modal {breakEven}</MarkName>
        </div>
      )}
    </figure>
  );
};
