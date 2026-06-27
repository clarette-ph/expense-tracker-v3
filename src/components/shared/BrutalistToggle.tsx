import { useMemo } from 'react';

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
      <label className="text-xs font-semibold text-[#666666] tracking-wider uppercase">
        {label}
      </label>
      
      {/* Container must have relative and overflow-hidden to clip the background pill */}
      <div className="relative flex bg-[#1A1A1A] rounded-2xl p-1 border border-[#333333] overflow-hidden">
        
        {/* Smooth Sliding Pill Background (Slides by 100% and morphs colors dynamically!) */}
        <div 
          className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-xl transition-all duration-300 ease-out z-0 ${
            checked ? 'bg-[#D3F5E4]' : 'bg-[#978DAC]'
          }`}
          style={{
            transform: `translateX(${checked ? '100%' : '0%'})`,
          }}
        />

        {/* Option 1 Button (Left) */}
        <button
          type="button"
          onClick={() => onChange(false)}
          // Added relative z-10 so it sits above the sliding pill, and transitions text color
          className={`relative z-10 flex-1 px-4 py-2 text-xs font-semibold rounded-xl transition-colors duration-300 ${
            !checked ? 'text-[#000000]' : 'text-[#666666] hover:text-[#FFFFFF]'
          }`}
        >
          {options[0]}
        </button>

        {/* Option 2 Button (Right) */}
        <button
          type="button"
          onClick={() => onChange(true)}
          // Added relative z-10 so it sits above the sliding pill, and transitions text color
          className={`relative z-10 flex-1 px-4 py-2 text-xs font-semibold rounded-xl transition-colors duration-300 ${
            checked ? 'text-[#000000]' : 'text-[#666666] hover:text-[#FFFFFF]'
          }`}
        >
          {options[1]}
        </button>
      </div>
    </div>
  );
}