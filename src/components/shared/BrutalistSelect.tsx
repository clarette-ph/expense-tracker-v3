import { ChevronDown } from 'lucide-react';

interface Option {
  value: string;
  label: string;
}

interface BrutalistSelectProps {
  label: string;
  value: string;
  onChange: (val: string) => void;
  options: Option[];
  className?: string;
}

export default function BrutalistSelect({
  label,
  value,
  onChange,
  options,
  className = '',
}: BrutalistSelectProps) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label className="text-label font-semibold uppercase tracking-label-tight text-subtle">
        {label}
      </label>
      <div className="relative">
        <select
          value={value}
          onChange={e => onChange(e.target.value)}
          className="w-full cursor-pointer appearance-none rounded-control border border-line bg-surface-input px-3 py-2.5 pr-9 text-body text-ink font-mono outline-none transition-colors focus:border-accent-purple-deep"
        >
          {options.map(opt => (
            <option key={opt.value} value={opt.value} className="bg-surface-input text-ink">
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-subtle" />
      </div>
    </div>
  );
}
