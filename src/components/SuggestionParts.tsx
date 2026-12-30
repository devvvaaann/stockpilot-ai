import React from 'react';
import { Minus, Plus } from 'lucide-react';

/**
 * The dashed line that the graphs on the Saran screen have in common. On one side
 * of it the day makes a profit, on the other side a loss.
 */
export const Mark: React.FC<{ at: number }> = ({ at }) => (
  <span
    aria-hidden="true"
    className="pointer-events-none absolute inset-y-0 z-10 -translate-x-1/2 border-l-[1.5px] border-dashed border-white/60"
    style={{ left: `${at}%` }}
  />
);

export const MarkName: React.FC<{ at: number; children: React.ReactNode }> = ({ at, children }) => (
  <span
    className="absolute -translate-x-1/2 whitespace-nowrap text-xs text-white/75 tabular-nums"
    style={{ left: `clamp(3rem, ${at}%, 100% - 3rem)` }}
  >
    {children}
  </span>
);

const SWATCH = 'h-2.5 w-2.5';
/** The looks of the areas, bars and lines that graphs explain in their key. */
export const LOOKS = {
  cost: `${SWATCH} bg-white/60`,
  profit: `${SWATCH} bg-mint`,
  profitArea: `${SWATCH} bg-mint/35`,
  lossArea: `${SWATCH} bg-rose-500/40`,
  breakEven: 'w-4 border-t-[1.5px] border-dashed border-white/60',
};

/** What the colours and lines of a graph stand for. */
export const GraphKey: React.FC<{ entries: { look: keyof typeof LOOKS; name: string }[] }> = ({ entries }) => (
  <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/75">
    {entries.map(({ look, name }) => (
      <span key={name} className="flex items-center gap-1.5">
        <span aria-hidden="true" className={LOOKS[look]} />
        {name}
      </span>
    ))}
  </figcaption>
);

/** The heading of a suggestion says what to do, the line under it why. */
export const SuggestionHead: React.FC<{ title: string; reason: string }> = ({ title, reason }) => (
  <div className="space-y-1.5">
    <h3 tabIndex={-1} className="text-balance text-xl font-semibold leading-snug text-white focus:outline-none">
      {title}
    </h3>
    <p className="text-[15px] leading-relaxed text-white/80">{reason}</p>
  </div>
);

/** Only the first thing to do on the screen gets the lime button. */
export const ActionButton: React.FC<{
  isMain: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ isMain, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={`min-h-[48px] w-full rounded-xl text-[15px] font-semibold transition-colors ${
      isMain ? 'bg-lime text-black hover:bg-lime/85' : 'border border-white/30 text-white hover:bg-white/5'
    }`}
  >
    {children}
  </button>
);

export const TextButton: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({
  onClick,
  children,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="min-h-[44px] text-left text-[13px] font-semibold text-white underline decoration-white/40 underline-offset-4 hover:decoration-white"
  >
    {children}
  </button>
);

const STEP_BUTTON =
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/25 text-white hover:bg-white/5 disabled:opacity-40';

/** Minus, the amount, plus. */
export const Stepper: React.FC<{
  /** What is being changed, for the buttons: "porsi besok". */
  what: string;
  value: string;
  canGoDown: boolean;
  onStep: (direction: 1 | -1) => void;
}> = ({ what, value, canGoDown, onStep }) => (
  <div role="group" aria-label={what} className="flex shrink-0 items-center gap-1">
    <button
      type="button"
      aria-label={`Kurangi ${what}`}
      disabled={!canGoDown}
      onClick={() => onStep(-1)}
      className={STEP_BUTTON}
    >
      <Minus aria-hidden="true" className="h-4 w-4" />
    </button>
    <output aria-live="polite" className="min-w-[88px] text-center text-[17px] font-semibold tabular-nums text-white">
      {value}
    </output>
    <button type="button" aria-label={`Tambah ${what}`} onClick={() => onStep(1)} className={STEP_BUTTON}>
      <Plus aria-hidden="true" className="h-4 w-4" />
    </button>
  </div>
);
