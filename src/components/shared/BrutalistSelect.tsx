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
    <div className={`flex flex-col gap-2 ${className}`}>
      <label className="text-xs font-medium text-[#666666] tracking-wider uppercase">
        {label}
      </label>
      <div className="relative">
        <select
          value={value}
          onChange={e => onChange(e.target.value)}
          className="w-full bg-[#1A1A1A] border border-[#333333] rounded-2xl px-4 py-3 text-[#FFFFFF] font-mono text-sm outline-none focus:border-[#978DAC] transition-colors appearance-none cursor-pointer pr-10"
        >
          {options.map(opt => (
            <option key={opt.value} value={opt.value} className="bg-[#1A1A1A] text-[#FFFFFF]">
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666666] pointer-events-none" />
      </div>
    </div>
  );
}
