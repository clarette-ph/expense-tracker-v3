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
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label className="text-label font-semibold uppercase tracking-label-tight text-subtle">
        {label}
      </label>
      
      <div className="relative flex overflow-hidden rounded-control border border-line bg-surface-input p-1">
        <div 
          className={`absolute bottom-1 left-1 top-1 z-0 w-[calc(50%-4px)] rounded-mini transition-all duration-300 ease-out ${
            checked ? 'bg-accent-mint' : 'bg-accent-purple-deep'
          }`}
          style={{
            transform: `translateX(${checked ? '100%' : '0%'})`,
          }}
        />
        <button
          type="button"
          onClick={() => onChange(false)}
          className={`relative z-10 flex-1 rounded-mini px-3 py-2 text-small font-semibold transition-colors duration-300 ${
            !checked ? 'text-black' : 'text-subtle hover:text-ink'
          }`}
        >
          {options[0]}
        </button>
        <button
          type="button"
          onClick={() => onChange(true)}
          className={`relative z-10 flex-1 rounded-mini px-3 py-2 text-small font-semibold transition-colors duration-300 ${
            checked ? 'text-black' : 'text-subtle hover:text-ink'
          }`}
        >
          {options[1]}
        </button>
      </div>
    </div>
  );
}