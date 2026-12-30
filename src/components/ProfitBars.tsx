import React from 'react';
import { profitWords } from '../ai/wording';
import { MarkName } from './SuggestionParts';

/** What different days earn: profit to the right of the dashed line, loss to the left. */
export const ProfitBars: React.FC<{ caption: string; days: { name: string; profit: number }[] }> = ({
  caption,
  days,
}) => {
  const high = Math.max(0, ...days.map((day) => day.profit));
  const low = Math.min(0, ...days.map((day) => day.profit));
  // A little room next to the line, so it can be seen when no day makes a loss, or every day does.
  const room = (high - low || 1) * 0.06;
  const start = low - room;
  const at = (profit: number) => ((profit - start) / (high + room - start)) * 100;

  return (
    <figure>
      <figcaption className="pb-1 text-xs text-white/75">{caption}</figcaption>
      <ul>
        {days.map(({ name, profit }) => (
          <li key={name} className="py-1.5">
            <p className="flex items-baseline justify-between gap-3 pb-1.5 text-[13px]">
              <span className="text-white/85">{name}</span>
              <span className="shrink-0 font-semibold text-white">{profitWords(profit)}</span>
            </p>
            <span aria-hidden="true" className="relative block h-2.5">
              <span
                className={`absolute inset-y-0 ${profit < 0 ? 'rounded-l bg-rose-500' : 'rounded-r bg-mint'}`}
                style={{
                  left: `${at(Math.min(0, profit))}%`,
                  width: `${Math.abs(at(profit) - at(0))}%`,
                }}
              />
              {/* Only as tall as the bar, so it does not run through the words. */}
              <span
                className="absolute -inset-y-1 -translate-x-1/2 border-l-[1.5px] border-dashed border-white/75"
                style={{ left: `${at(0)}%` }}
              />
            </span>
          </li>
        ))}
      </ul>
      <div className="relative h-5 pt-1">
        <MarkName at={at(0)}>Balik modal</MarkName>
      </div>
    </figure>
  );
};
