export default function ApiStatusBadge({ health, className = '' }) {
  const status = health?.status ?? 'loading';
  const label =
    status === 'online' ? 'API online' : status === 'offline' ? 'API offline' : 'Checking API';
  const dotClass =
    status === 'online'
      ? 'bg-pitch-400 animate-pulse-dot'
      : status === 'offline'
        ? 'bg-rose-400'
        : 'bg-amber-300';

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-slate-100 ${className}`.trim()}
    >
      <span className={`h-2 w-2 rounded-full ${dotClass}`} aria-hidden="true" />
      {label}
    </span>
  );
}
