import React, { useState } from 'react';
import type { StallBrief } from '../ai/brief';
import { amount, listNames } from '../ai/wording';

/** Where a number of portions sits on a ruler that runs a bit past the portions needed. */
function positionOn(target: number, breakEven: number | null) {
  const end = Math.max(target, breakEven !== null && breakEven < target * 1.6 ? breakEven : 0) * 1.25;
  return (portions: number) => Math.min(100, (portions / end) * 100);
}

const Mark: React.FC<{ at: number }> = ({ at }) => (
  <span
    aria-hidden="true"
    className="pointer-events-none absolute inset-y-0 z-10 -translate-x-1/2 border-l-[1.5px] border-dashed border-white/60"
    style={{ left: `${at}%` }}
  />
);

const MarkName: React.FC<{ at: number; children: React.ReactNode }> = ({ at, children }) => (
  <span
    className="absolute -translate-x-1/2 whitespace-nowrap text-xs text-white/75 tabular-nums"
    style={{ left: `clamp(3rem, ${at}%, 100% - 3rem)` }}
  >
    {children}
  </span>
);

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

interface PortionRulerProps {
  brief: StallBrief;
  isBusy: boolean;
  onAsk: (question: string) => void;
}

/** Every ingredient measured in portions. Lime marks what runs out and stops sales tomorrow. */
export const PortionRuler: React.FC<PortionRulerProps> = ({ brief, isBusy, onAsk }) => {
  const [openId, setOpenId] = useState<string | null>(null);
  const { target, breakEven, rows, stops, drafts } = brief;
  const at = positionOn(target, breakEven);
  const breakEvenAt = breakEven !== null && at(breakEven) < 100 ? at(breakEven) : null;

  return (
    <figure>
      <figcaption className="relative h-5 text-xs text-white/75">
        Cukup untuk berapa porsi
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
                    <span>{row.name}</span>
                    {/* Its own black ground keeps the dashed lines from crossing the number. */}
                    <span className="relative z-20 bg-black pl-1 tabular-nums group-hover:bg-coal">
                      {onlyFor ? onlyFor.covers : row.coversPortions}
                      <span className="sr-only"> porsi</span>
                      {onlyFor && <span className="font-normal text-white/65">, perlu {onlyFor.wanted}</span>}
                    </span>
                  </span>
                  <Bar from={at(row.coversPortions)} to={at(row.coversWithDrafts)} strong={isStop} />
                </button>
                {isOpen && (
                  <div className="relative z-20 bg-black pb-2 pl-2 text-[13px] leading-relaxed text-white/75">
                    <p>
                      {onlyFor && `Hanya dipakai di ${listNames(onlyFor.menus)}. `}
                      Sisa {amount(row.stock, row.unit)}
                      {row.shortQty > 0 ? `, kurang ${amount(row.shortQty, row.unit)}` : ', cukup'} untuk{' '}
                      {onlyFor ? onlyFor.wanted : target} porsi besok.
                      {row.inDrafts > 0 && ` Di draf pesanan ada ${amount(row.inDrafts, row.unit)}.`}
                    </p>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onAsk(`Pemasok mana yang paling murah untuk ${row.name}?`)}
                      className="min-h-[44px] font-semibold text-lime underline underline-offset-4 disabled:opacity-60"
                    >
                      Bandingkan pemasok
                    </button>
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

/** One line of the same ruler: how far a purchase brings the stall. */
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
        {before} jadi {after} porsi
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
