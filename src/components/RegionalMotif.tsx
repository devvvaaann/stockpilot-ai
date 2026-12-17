import React from 'react';

interface RegionalMotifProps {
  motifType: 'mega-mendung' | 'kawung' | 'songket';
  accentHex: string;
}

export const RegionalMotif: React.FC<RegionalMotifProps> = ({
  motifType,
  accentHex,
}) => {
  if (motifType === 'mega-mendung') {
    return (
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute right-0 top-0 h-full w-56 opacity-[0.11]"
        viewBox="0 0 240 180"
        fill="none"
      >
        <path
          d="M40 42C55 24 85 24 100 42C115 24 145 24 160 42C175 60 205 60 220 42"
          stroke={accentHex}
          strokeWidth="1.5"
        />
        <path
          d="M20 74C40 50 75 50 95 74C115 50 150 50 170 74C190 98 220 98 240 74"
          stroke="#D4AF37"
          strokeWidth="1.2"
        />
        <path
          d="M50 108C70 86 105 86 125 108C145 86 180 86 200 108C215 125 230 125 245 108"
          stroke={accentHex}
          strokeWidth="1.4"
        />
        <path
          d="M70 142C90 124 120 124 140 142C160 124 190 124 210 142"
          stroke="#D4AF37"
          strokeWidth="1"
        />
      </svg>
    );
  }

  if (motifType === 'kawung') {
    return (
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute right-2 top-1 h-full w-48 opacity-[0.11]"
        viewBox="0 0 200 180"
        fill="none"
      >
        {[40, 100, 160].map((cx) =>
          [40, 100, 160].map((cy) => (
            <g key={`${cx}-${cy}`}>
              <ellipse
                cx={cx}
                cy={cy - 14}
                rx="8"
                ry="14"
                stroke={accentHex}
                strokeWidth="1.2"
              />
              <ellipse
                cx={cx}
                cy={cy + 14}
                rx="8"
                ry="14"
                stroke={accentHex}
                strokeWidth="1.2"
              />
              <ellipse
                cx={cx - 14}
                cy={cy}
                rx="14"
                ry="8"
                stroke="#D4AF37"
                strokeWidth="1.1"
              />
              <ellipse
                cx={cx + 14}
                cy={cy}
                rx="14"
                ry="8"
                stroke="#D4AF37"
                strokeWidth="1.1"
              />
              <circle cx={cx} cy={cy} r="3" fill="#D4AF37" />
            </g>
          ))
        )}
      </svg>
    );
  }

  // Songket Minang geometric diamonds
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute right-0 top-0 h-full w-52 opacity-[0.12]"
      viewBox="0 0 220 180"
      fill="none"
    >
      {[30, 85, 140, 195].map((cx) =>
        [35, 90, 145].map((cy) => (
          <g key={`${cx}-${cy}`}>
            <polygon
              points={`${cx},${cy - 22} ${cx + 22},${cy} ${cx},${cy + 22} ${cx - 22},${cy}`}
              stroke={accentHex}
              strokeWidth="1.3"
            />
            <polygon
              points={`${cx},${cy - 10} ${cx + 10},${cy} ${cx},${cy + 10} ${cx - 10},${cy}`}
              stroke="#D4AF37"
              strokeWidth="1"
            />
          </g>
        ))
      )}
    </svg>
  );
};

interface SectionOrnamentTitleProps {
  title: string;
  accentHex?: string;
}

export const SectionOrnamentTitle: React.FC<SectionOrnamentTitleProps> = ({
  title,
  accentHex = '#D4AF37',
}) => {
  return (
    <div className="flex items-center gap-3 py-1">
      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#D4AF37]/30 to-[#D4AF37]/50" />
      <div className="flex items-center gap-2 shrink-0">
        <span
          aria-hidden="true"
          className="inline-block h-1.5 w-1.5 rotate-45"
          style={{ backgroundColor: accentHex }}
        />
        <h2 className="font-serif-display text-[15px] font-semibold tracking-wide text-[#F5EFE6] whitespace-nowrap">
          {title}
        </h2>
        <span
          aria-hidden="true"
          className="inline-block h-1.5 w-1.5 rotate-45"
          style={{ backgroundColor: accentHex }}
        />
      </div>
      <div className="h-px flex-1 bg-gradient-to-l from-transparent via-[#D4AF37]/30 to-[#D4AF37]/50" />
    </div>
  );
};
