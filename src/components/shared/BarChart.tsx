interface BarChartProps {
  data: {
    label: string;
    value: number;
  }[];
  max?: number;
  height?: number;
  className?: string;
  barColor?: string;
  trackColor?: string;
  horizontal?: boolean;
}

export default function BarChart({
  data,
  max,
  height = 160,
  className = '',
  barColor = '#1A1A1A',
  trackColor = 'rgba(26,26,26,0.3)',
  horizontal = false,
}: BarChartProps) {
  const computedMax = max ?? Math.max(1, ...data.map(d => d.value));

  if (horizontal) {
    return (
      <div className={`flex flex-col gap-3 ${className}`}>
        {data.map((d, i) => {
          const pct = Math.max((d.value / computedMax) * 100, 1);
          return (
            <div key={i} className="flex items-center gap-3">
              <span className="text-xs text-[#000000] font-medium w-20 shrink-0 truncate">{d.label}</span>
              <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: trackColor }}>
                <div
                  className="h-full rounded-full"
                  style={{ width: `${pct}%`, backgroundColor: barColor }}
                />
              </div>
              <span className="text-xs text-[#000000] font-mono shrink-0 w-16 text-right">{d.value}</span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`flex items-end justify-between gap-3 ${className}`} style={{ height }}>
      {data.map((d, i) => (
        <div key={i} className="flex flex-col items-center gap-2 flex-1">
          <div className="w-full flex items-end justify-center" style={{ height: height - 28 }}>
            <div
              className="w-3 rounded-full"
              style={{ height: `${Math.max((d.value / computedMax) * 100, 3)}%`, backgroundColor: barColor }}
            />
          </div>
          <span className="text-[10px] font-medium text-[#666666] tracking-wider">{d.label}</span>
        </div>
      ))}
    </div>
  );
}
