const TONES = [
  'from-emerald-500 to-teal-700',
  'from-sky-500 to-blue-700',
  'from-amber-400 to-orange-600',
  'from-violet-500 to-purple-700',
  'from-rose-500 to-pink-700',
  'from-cyan-500 to-teal-700',
];

const SIZES = {
  sm: 'h-8 w-8 rounded-lg text-xs',
  md: 'h-9 w-9 rounded-xl text-sm',
  lg: 'h-11 w-11 rounded-xl text-base',
};

export function teamInitials(name = '') {
  const words = String(name)
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return String(name).slice(0, 2).toUpperCase();
}

export function teamTone(name = '') {
  let hash = 0;
  for (const char of String(name)) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return TONES[hash % TONES.length];
}

export default function TeamBadge({ name = '', size = 'md', className = '' }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center bg-gradient-to-br font-display font-extrabold uppercase tracking-wide text-white shadow-sm ${teamTone(name)} ${SIZES[size] ?? SIZES.md} ${className}`.trim()}
    >
      {teamInitials(name)}
    </span>
  );
}
