interface BrutalistInputProps {
  label: string;
  value: string | number;
  onChange: (val: string) => void;
  type?: 'text' | 'number' | 'date' | 'email';
  placeholder?: string;
  className?: string;
  step?: string;
  min?: string;
  disabled?: boolean;
}

export default function BrutalistInput({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  className = '',
  step,
  min,
  disabled,
}: BrutalistInputProps) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <label className="text-xs font-medium text-[#666666] tracking-wider uppercase">
        {label}
      </label>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        step={step}
        min={min}
        disabled={disabled}
        className="bg-[#1A1A1A] border border-[#333333] rounded-2xl px-4 py-3 text-[#FFFFFF] font-mono text-sm outline-none focus:border-[#978DAC] transition-colors placeholder:text-[#666666] disabled:text-[#666666] disabled:border-[#1A1A1A]"
      />
    </div>
  );
}
