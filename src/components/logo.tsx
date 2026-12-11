type LogoMarkProps = {
  className?: string;
};

export function LogoMark({ className }: LogoMarkProps) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="15" fill="#C75A3A" />
      <g fill="#FAF7F0">
        <rect x="9" y="13" width="26" height="8" rx="2" />
        <rect x="18" y="13" width="8" height="34" rx="2" />
      </g>
      <circle cx="44" cy="32" r="10.5" fill="none" stroke="#FAF7F0" strokeWidth="6" />
      <path d="M52 40 L59 47" stroke="#FAF7F0" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className }: LogoMarkProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className ?? ""}`}>
      <LogoMark className="h-9 w-9 shrink-0" />
      <span className="font-display text-xl font-bold tracking-wide">
        Tool<span className="text-[var(--primary)]">Qube</span>
      </span>
    </span>
  );
}
