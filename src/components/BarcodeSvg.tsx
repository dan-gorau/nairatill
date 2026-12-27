import React from 'react';
import { getBarcodeBars } from '../lib/barcode.ts';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  className?: string;
  showText?: boolean;
}

export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({
  value,
  height = 44,
  className = '',
  showText = true,
}) => {
  const bars = getBarcodeBars(value);
  const last = bars[bars.length - 1];
  const width = last ? last.x + last.w + 6 : 120;

  return (
    <div className={`inline-flex flex-col items-center bg-white px-2 py-1 ${className}`}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full max-w-[200px]"
        style={{ height }}
        role="img"
        aria-label={`Barcode ${value}`}
      >
        {bars.map((b, i) => (
          <rect key={i} x={b.x} y={0} width={b.w} height={height} fill="#0f172a" />
        ))}
      </svg>
      {showText && (
        <span className="mt-1 font-mono text-[11px] tracking-[0.14em] text-slate-900 tabular-nums">
          {value}
        </span>
      )}
    </div>
  );
};
