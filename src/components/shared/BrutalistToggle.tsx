interface BrutalistToggleProps {
  label: string;
  checked: boolean;
  onChange: (val: boolean) => void;
  className?: string;
  options?: [string, string];
}

export default function BrutalistToggle({
  label,
  checked,
  onChange,
  className = '',
  options = ['OFF', 'ON'],
}: BrutalistToggleProps) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <label className="text-xs font-medium text-[#666666] tracking-wider uppercase">
        {label}
      </label>
      <div className="flex bg-[#1A1A1A] rounded-2xl p-1 border border-[#333333]">
        <button
          type="button"
          onClick={() => onChange(false)}
          className={`flex-1 px-4 py-2 text-xs font-semibold rounded-xl transition-all ${
            !checked ? 'bg-[#978DAC] text-[#000000]' : 'text-[#666666] hover:text-[#FFFFFF]'
          }`}
        >
          {options[0]}
        </button>
        <button
          type="button"
          onClick={() => onChange(true)}
          className={`flex-1 px-4 py-2 text-xs font-semibold rounded-xl transition-all ${
            checked ? 'bg-[#978DAC] text-[#000000]' : 'text-[#666666] hover:text-[#FFFFFF]'
          }`}
        >
          {options[1]}
        </button>
      </div>
    </div>
  );
}
