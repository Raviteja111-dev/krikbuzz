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
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-300 ${className}`.trim()}
    >
      <span className={`h-2 w-2 rounded-full ${dotClass}`} aria-hidden="true" />
      {label}
    </span>
  );
}
