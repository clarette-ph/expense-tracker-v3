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
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label className="text-label font-semibold uppercase tracking-label-tight text-subtle">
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
        className="rounded-control border border-line bg-surface-input px-3 py-2.5 text-body text-ink font-mono outline-none transition-colors placeholder:text-subtle focus:border-accent-purple-deep disabled:border-surface-input disabled:text-subtle"
      />
    </div>
  );
}
