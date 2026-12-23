export default function IntroStill() {
  return (
    <svg
      data-testid="cinematic-intro-still"
      viewBox="0 0 800 600"
      preserveAspectRatio="xMidYMid slice"
      className="h-full w-full"
      role="presentation"
      focusable="false"
    >
      <defs>
        <linearGradient id="kb-intro-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0a1729" />
          <stop offset="55%" stopColor="#071120" />
          <stop offset="100%" stopColor="#03060c" />
        </linearGradient>
        <radialGradient id="kb-intro-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.65" />
          <stop offset="45%" stopColor="#38bdf8" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="kb-intro-glow-green" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#4ade80" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#4ade80" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="kb-intro-field" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#14532d" />
          <stop offset="100%" stopColor="#052e16" />
        </linearGradient>
        <linearGradient id="kb-intro-strip" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#b18b5b" />
          <stop offset="100%" stopColor="#6b5435" />
        </linearGradient>
        <linearGradient id="kb-intro-rope" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="50%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
        <linearGradient id="kb-intro-trail" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fef08a" stopOpacity="0" />
          <stop offset="100%" stopColor="#fef08a" stopOpacity="0.9" />
        </linearGradient>
        <radialGradient id="kb-intro-vignette" cx="50%" cy="46%" r="72%">
          <stop offset="55%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.55" />
        </radialGradient>
      </defs>

      <rect width="800" height="600" fill="url(#kb-intro-bg)" />

      <ellipse cx="150" cy="90" rx="230" ry="180" fill="url(#kb-intro-glow)" />
      <ellipse cx="650" cy="90" rx="230" ry="180" fill="url(#kb-intro-glow)" />
      <ellipse cx="400" cy="360" rx="330" ry="180" fill="url(#kb-intro-glow-green)" />

      <ellipse cx="400" cy="300" rx="388" ry="205" fill="#081120" stroke="#1e293b" strokeWidth="2" />
      <ellipse cx="400" cy="300" rx="352" ry="180" fill="#0a1729" stroke="#334155" strokeWidth="1" strokeDasharray="4 10" />
      <ellipse cx="400" cy="304" rx="320" ry="160" fill="#0c1c30" />
      <path d="M80 330 Q400 545 720 330" fill="none" stroke="#22d3ee" strokeOpacity="0.28" strokeWidth="2" />

      <g fill="#e0f2fe">
        <rect x="118" y="74" width="64" height="20" rx="4" fill="#dbeafe" className="motion-safe:animate-pulse" />
        <rect x="618" y="74" width="64" height="20" rx="4" fill="#dbeafe" className="motion-safe:animate-pulse" />
      </g>
      <g stroke="#334155" strokeWidth="3">
        <line x1="150" y1="94" x2="150" y2="200" />
        <line x1="650" y1="94" x2="650" y2="200" />
      </g>

      <ellipse cx="400" cy="326" rx="296" ry="142" fill="url(#kb-intro-field)" stroke="#14532d" strokeWidth="2" />
      <ellipse cx="400" cy="326" rx="272" ry="128" fill="none" stroke="url(#kb-intro-rope)" strokeWidth="3" opacity="0.85" />

      <path d="M372 196 L428 196 L456 468 L344 468 Z" fill="url(#kb-intro-strip)" opacity="0.92" />
      <g stroke="#f8fafc" strokeOpacity="0.6" strokeWidth="2">
        <line x1="366" y1="436" x2="434" y2="436" />
        <line x1="376" y1="212" x2="424" y2="212" />
        <line x1="372" y1="416" x2="372" y2="436" />
        <line x1="428" y1="416" x2="428" y2="436" />
        <line x1="381" y1="212" x2="381" y2="228" />
        <line x1="419" y1="212" x2="419" y2="228" />
      </g>

      <g stroke="#f8fafc" strokeWidth="2.5" strokeLinecap="round">
        <line x1="394" y1="438" x2="394" y2="452" />
        <line x1="400" y1="438" x2="400" y2="452" />
        <line x1="406" y1="438" x2="406" y2="452" />
        <line x1="394" y1="210" x2="394" y2="224" />
        <line x1="400" y1="210" x2="400" y2="224" />
        <line x1="406" y1="210" x2="406" y2="224" />
      </g>

      <path d="M400 184 Q402 320 440 440" fill="none" stroke="url(#kb-intro-trail)" strokeWidth="3" strokeDasharray="6 9" />
      <circle cx="440" cy="438" r="6" fill="#fef08a" />
      <circle cx="440" cy="438" r="13" fill="#fde68a" opacity="0.25" className="motion-safe:animate-ping" />

      <g fill="#38bdf8">
        <circle cx="448" cy="428" r="7" />
        <rect x="441" y="435" width="14" height="24" rx="6" />
        <circle cx="362" cy="198" r="6.5" />
        <rect x="356" y="205" width="12" height="21" rx="5" />
        <circle cx="405" cy="478" r="6" />
        <rect x="399" y="484" width="12" height="18" rx="5" />
      </g>
      <g fill="#fbbf24">
        <circle cx="398" cy="178" r="6.5" />
        <rect x="392" y="185" width="12" height="22" rx="5" />
        <circle cx="232" cy="356" r="5" />
        <rect x="227" y="361" width="10" height="16" rx="4" />
        <circle cx="596" cy="344" r="5" />
        <rect x="591" y="349" width="10" height="16" rx="4" />
      </g>
      <g fill="#38bdf8" opacity="0.9">
        <circle cx="286" cy="252" r="4.5" />
        <rect x="282" y="256" width="9" height="14" rx="4" />
        <circle cx="538" cy="262" r="4.5" />
        <rect x="534" y="266" width="9" height="14" rx="4" />
      </g>

      <rect x="0" y="0" width="800" height="600" fill="url(#kb-intro-vignette)" />
    </svg>
  );
}
