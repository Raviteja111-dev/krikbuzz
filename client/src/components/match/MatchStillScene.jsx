import { overBallColor, overBallHeight } from './match3dData.js';

export default function MatchStillScene({ balls }) {
  const count = balls.length;
  const spread = count > 1 ? Math.min(40, 360 / (count - 1)) : 0;
  const startX = 400 - ((count - 1) * spread) / 2;

  return (
    <svg
      data-testid="match-3d-still"
      viewBox="0 0 800 450"
      preserveAspectRatio="xMidYMid slice"
      className="h-full w-full"
      role="presentation"
      focusable="false"
    >
      <defs>
        <linearGradient id="kb-match-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0a1729" />
          <stop offset="58%" stopColor="#071120" />
          <stop offset="100%" stopColor="#03060c" />
        </linearGradient>
        <radialGradient id="kb-match-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="kb-match-glow-green" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#4ade80" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#4ade80" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="kb-match-field" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#14532d" />
          <stop offset="100%" stopColor="#052e16" />
        </linearGradient>
        <linearGradient id="kb-match-strip" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#b18b5b" />
          <stop offset="100%" stopColor="#6b5435" />
        </linearGradient>
        <linearGradient id="kb-match-rope" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="50%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
        <radialGradient id="kb-match-vignette" cx="50%" cy="46%" r="72%">
          <stop offset="55%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.6" />
        </radialGradient>
      </defs>

      <rect width="800" height="450" fill="url(#kb-match-bg)" />
      <ellipse cx="140" cy="60" rx="210" ry="150" fill="url(#kb-match-glow)" />
      <ellipse cx="660" cy="60" rx="210" ry="150" fill="url(#kb-match-glow)" />
      <ellipse cx="400" cy="270" rx="320" ry="170" fill="url(#kb-match-glow-green)" />

      <ellipse cx="400" cy="245" rx="384" ry="188" fill="#081120" stroke="#1e293b" strokeWidth="2" />
      <ellipse cx="400" cy="245" rx="348" ry="165" fill="#0a1729" stroke="#334155" strokeWidth="1" strokeDasharray="4 10" />
      <ellipse cx="400" cy="250" rx="316" ry="148" fill="#0c1c30" />

      <g fill="#e0f2fe">
        <rect x="100" y="46" width="58" height="18" rx="4" fill="#dbeafe" className="motion-safe:animate-pulse" />
        <rect x="642" y="46" width="58" height="18" rx="4" fill="#dbeafe" className="motion-safe:animate-pulse" />
      </g>
      <g stroke="#334155" strokeWidth="3">
        <line x1="129" y1="64" x2="129" y2="150" />
        <line x1="671" y1="64" x2="671" y2="150" />
      </g>

      <ellipse cx="400" cy="285" rx="286" ry="136" fill="url(#kb-match-field)" stroke="#14532d" strokeWidth="2" />
      <ellipse cx="400" cy="285" rx="262" ry="122" fill="none" stroke="url(#kb-match-rope)" strokeWidth="3" opacity="0.85" />

      {balls.map((ball, index) => {
        const x = startX + index * spread;
        const height = overBallHeight(ball) * 27;
        const color = overBallColor(ball);
        return (
          <g key={`${ball.seq ?? index}-${index}`}>
            <ellipse cx={x} cy="196" rx="12" ry="4" fill={color} opacity="0.3" />
            <rect x={x - 7} y={192 - height} width="14" height={height} rx="4" fill={color} opacity="0.95" />
            <circle cx={x} cy={192 - height} r="4.5" fill={color} />
          </g>
        );
      })}

      <path d="M380 196 L420 196 L456 420 L344 420 Z" fill="url(#kb-match-strip)" opacity="0.95" />
      <g stroke="#f8fafc" strokeOpacity="0.6" strokeWidth="2">
        <line x1="360" y1="388" x2="440" y2="388" />
        <line x1="375" y1="212" x2="425" y2="212" />
        <line x1="372" y1="364" x2="372" y2="388" />
        <line x1="428" y1="364" x2="428" y2="388" />
        <line x1="379" y1="212" x2="379" y2="230" />
        <line x1="421" y1="212" x2="421" y2="230" />
      </g>

      <g stroke="#f8fafc" strokeWidth="2.5" strokeLinecap="round">
        <line x1="393" y1="390" x2="393" y2="404" />
        <line x1="400" y1="390" x2="400" y2="404" />
        <line x1="407" y1="390" x2="407" y2="404" />
        <line x1="393" y1="208" x2="393" y2="222" />
        <line x1="400" y1="208" x2="400" y2="222" />
        <line x1="407" y1="208" x2="407" y2="222" />
      </g>

      <g fill="#38bdf8">
        <circle cx="445" cy="380" r="8" />
        <rect x="437" y="388" width="16" height="27" rx="7" />
        <circle cx="366" cy="228" r="7" />
        <rect x="359" y="235" width="14" height="24" rx="6" />
      </g>
      <g fill="#fbbf24">
        <circle cx="400" cy="206" r="7" />
        <rect x="393" y="213" width="14" height="24" rx="6" />
      </g>

      <rect width="800" height="450" fill="url(#kb-match-vignette)" />
    </svg>
  );
}
