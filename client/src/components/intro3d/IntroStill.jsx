const TEAMS = {
  blue: {
    jersey: '#2463c9',
    pants: '#143b78',
    trim: '#ff9933',
    cap: '#1a4c98',
    helmet: '#1b4f9c',
    dark: '#0e2f60',
  },
  gold: {
    jersey: '#e4a521',
    pants: '#152d52',
    trim: '#0b2b50',
    cap: '#152d52',
    helmet: '#c88a12',
    dark: '#a57212',
  },
};
const SKIN = '#d9a57b';
const PADS = '#f2f4f8';
const GLOVES = '#e8eef7';

const STILL_PLAYERS = [
  { id: 'long-on', x: 304, y: 262, scale: 0.5, pose: 'ready', team: 'gold' },
  { id: 'long-off', x: 486, y: 265, scale: 0.5, pose: 'standing', team: 'gold' },
  { id: 'bowler', x: 412, y: 248, scale: 0.57, pose: 'bowler', team: 'gold' },
  { id: 'non-striker', x: 421, y: 289, scale: 0.59, pose: 'batting', team: 'blue' },
  { id: 'fine-leg', x: 198, y: 333, scale: 0.62, pose: 'ready', team: 'gold' },
  { id: 'point', x: 611, y: 343, scale: 0.61, pose: 'standing', team: 'gold' },
  { id: 'midwicket', x: 246, y: 424, scale: 0.72, pose: 'ready', team: 'gold' },
  { id: 'cover', x: 563, y: 428, scale: 0.72, pose: 'ready', team: 'gold' },
  { id: 'striker', x: 370, y: 463, scale: 1.02, pose: 'batting', team: 'blue' },
  { id: 'foreground', x: 248, y: 471, scale: 0.86, pose: 'ready', team: 'gold' },
  { id: 'keeper', x: 401, y: 483, scale: 0.86, pose: 'keeper', team: 'gold' },
];

const STILL_TOWERS = [
  { id: 'far-left', x: 168, y: 58, baseX: 118, baseY: 270, tilt: -8, scale: 0.94 },
  { id: 'far-right', x: 632, y: 58, baseX: 682, baseY: 270, tilt: 8, scale: 0.94 },
  { id: 'side-left', x: 58, y: 110, baseX: 30, baseY: 258, tilt: -14, scale: 0.7 },
  { id: 'side-right', x: 742, y: 110, baseX: 770, baseY: 258, tilt: 14, scale: 0.7 },
];

const CROWD_ROWS = Array.from({ length: 9 }, (_, row) => ({
  rx: 338 - row * 7.1,
  ry: 171 - row * 7.1,
  cy: 298 + row * 1.65,
}));

const LIGHT_COLUMNS = [-2.36, -1.77, -1.18, -0.59, 0, 0.59, 1.18, 1.77, 2.36];

function buildStars() {
  let seed = 4931;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: 76 }, (_, index) => ({
    id: index,
    x: 20 + random() * 760,
    y: 8 + random() * 178,
    r: 0.45 + random() * 1.05,
    opacity: 0.25 + random() * 0.6,
  }));
}

const STARS = buildStars();

function Fielder({ kit, ready }) {
  const leftLeg = ready ? 'M -4 -21 L -11 -10 L -9 -1' : 'M -4 -21 L -6 -2';
  const rightLeg = ready ? 'M 4 -21 L 11 -10 L 9 -1' : 'M 4 -21 L 6 -2';
  return (
    <>
      <path d={leftLeg} fill="none" stroke={kit.pants} strokeWidth="6.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d={rightLeg} fill="none" stroke={kit.pants} strokeWidth="6.6" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="-9" cy="0.5" rx="4.3" ry="2.1" fill="#e8eef7" />
      <ellipse cx="9" cy="0.5" rx="4.3" ry="2.1" fill="#e8eef7" />
      <path
        d="M -8 -42 C -9.5 -35 -8 -26 -6 -20 L 6 -20 C 8 -26 9 -35 8 -42 C 4 -45 -4 -45 -8 -42 Z"
        fill={kit.jersey}
      />
      <rect x="-7.5" y="-31.5" width="15" height="3" rx="1.5" fill={kit.trim} />
      <path d="M -2 -41 L -2.6 -22" stroke="rgba(255,255,255,0.13)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="0" cy="-48" r="5.3" fill={SKIN} />
      <path d="M -6.1 -48.4 Q 0 -57.2 6.1 -48.4 Z" fill={kit.cap} />
      <path d="M 1 -49.4 L 9 -47.8 L 8.4 -46.3 L 1 -47" fill={kit.cap} />
      {ready ? (
        <>
          <path d="M -8 -39 L -15 -31 L -10 -23" fill="none" stroke={kit.jersey} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M 8 -39 L 15 -31 L 10 -23" fill="none" stroke={kit.jersey} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="-10" cy="-22" r="2.4" fill={SKIN} />
          <circle cx="10" cy="-22" r="2.4" fill={SKIN} />
        </>
      ) : (
        <>
          <path d="M -8 -39 L -12.5 -24" fill="none" stroke={kit.jersey} strokeWidth="4.5" strokeLinecap="round" />
          <path d="M 8 -39 L 12.5 -24" fill="none" stroke={kit.jersey} strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="-12.5" cy="-23" r="2.4" fill={SKIN} />
          <circle cx="12.5" cy="-23" r="2.4" fill={SKIN} />
        </>
      )}
    </>
  );
}

function Batter({ kit }) {
  return (
    <>
      <path d="M -4 -22 L -8 -4" fill="none" stroke={kit.pants} strokeWidth="7.2" strokeLinecap="round" />
      <path d="M 4 -22 L 9 -4" fill="none" stroke={kit.pants} strokeWidth="7.2" strokeLinecap="round" />
      <path d="M -5 -18 L -8.6 -5" fill="none" stroke={PADS} strokeWidth="5.8" strokeLinecap="round" />
      <path d="M 5 -18 L 9.6 -5" fill="none" stroke={PADS} strokeWidth="5.8" strokeLinecap="round" />
      <path d="M -4 -12 L -6.8 -11" stroke="#cbd5e1" strokeWidth="1" />
      <path d="M 6 -12 L 9 -11" stroke="#cbd5e1" strokeWidth="1" />
      <ellipse cx="-9" cy="-1" rx="4.8" ry="2.2" fill="#eef2f8" />
      <ellipse cx="11" cy="-1" rx="4.8" ry="2.2" fill="#eef2f8" />
      <path
        d="M -8 -42 C -9.5 -35 -8 -26 -6 -20 L 6 -20 C 8 -26 9 -35 8 -42 C 4 -45 -4 -45 -8 -42 Z"
        fill={kit.jersey}
      />
      <rect x="-7.5" y="-31.5" width="15" height="3" rx="1.5" fill={kit.trim} />
      <path d="M -2 -41 L -2.6 -22" stroke="rgba(255,255,255,0.14)" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="0" cy="-48" r="5.4" fill={SKIN} />
      <circle cx="0" cy="-49" r="6.4" fill={kit.helmet} />
      <path d="M -6.2 -50.2 Q 0 -56.4 6.2 -50.2" fill="none" stroke={kit.trim} strokeWidth="1.1" />
      <path d="M 4.2 -52 L 5.2 -45.5" stroke="#cbd5e1" strokeWidth="0.95" strokeLinecap="round" />
      <path d="M 5.5 -51 L 6.4 -46" stroke="#cbd5e1" strokeWidth="0.8" strokeLinecap="round" />
      <path d="M 7 -40 Q 13 -35 8 -28" fill="none" stroke={kit.jersey} strokeWidth="4.6" strokeLinecap="round" />
      <path d="M -7 -40 Q -3 -32 6 -30" fill="none" stroke={kit.jersey} strokeWidth="4.6" strokeLinecap="round" />
      <circle cx="7.4" cy="-27.5" r="2.6" fill={GLOVES} />
      <circle cx="5.2" cy="-29.6" r="2.5" fill={GLOVES} />
      <line x1="7" y1="-28" x2="10.4" y2="-15.2" stroke="#cdb68d" strokeWidth="2.7" strokeLinecap="round" />
      <line x1="7" y1="-28" x2="8.3" y2="-23.4" stroke="#1e293b" strokeWidth="3" strokeLinecap="round" />
      <path
        d="M 7.8 -16.2 L 12.6 -17.4 L 18.3 3.2 L 12.4 5 Z"
        fill="#e7cb9c"
        stroke="#c9aa76"
        strokeWidth="0.65"
      />
      <path d="M 10.5 -11.5 L 14.8 -12.6" stroke={kit.trim} strokeWidth="2.2" />
    </>
  );
}

function Keeper({ kit }) {
  return (
    <>
      <path d="M -5 -18 L -14 -9 L -12 -1" fill="none" stroke={kit.pants} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 5 -18 L 14 -9 L 12 -1" fill="none" stroke={kit.pants} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M -6 -14 L -13 -8 L -11.8 -2" fill="none" stroke={PADS} strokeWidth="5.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 6 -14 L 13 -8 L 11.8 -2" fill="none" stroke={PADS} strokeWidth="5.6" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="-12" cy="0.5" rx="4.6" ry="2.1" fill="#eef2f8" />
      <ellipse cx="12" cy="0.5" rx="4.6" ry="2.1" fill="#eef2f8" />
      <path
        d="M -9 -35 C -10.5 -29 -9.5 -23 -7 -17 L 7 -17 C 9.5 -23 10.5 -29 9 -35 C 5 -38 -5 -38 -9 -35 Z"
        fill={kit.jersey}
      />
      <rect x="-8.5" y="-26" width="17" height="3" rx="1.5" fill={kit.trim} />
      <circle cx="0" cy="-40" r="5.3" fill={SKIN} />
      <circle cx="0" cy="-41" r="6.4" fill={kit.helmet} />
      <path d="M 4 -44 L 5 -38" stroke="#cbd5e1" strokeWidth="0.95" strokeLinecap="round" />
      <path d="M -9 -33 L -17 -26 L -14.5 -18" fill="none" stroke={kit.jersey} strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 9 -33 L 17 -26 L 14.5 -18" fill="none" stroke={kit.jersey} strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="-14.5" cy="-16.8" r="3.3" fill={GLOVES} />
      <circle cx="14.5" cy="-16.8" r="3.3" fill={GLOVES} />
    </>
  );
}

function Bowler({ kit }) {
  return (
    <>
      <path d="M -3 -22 L -11 -10 L -10 -1" fill="none" stroke={kit.pants} strokeWidth="6.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 3 -22 L 9 -11 L 18 -8" fill="none" stroke={kit.pants} strokeWidth="6.8" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="-10.5" cy="1" rx="4.4" ry="2.1" fill="#e8eef7" />
      <ellipse cx="19.5" cy="-7.5" rx="4.3" ry="2" fill="#e8eef7" transform="rotate(18 19.5 -7.5)" />
      <path
        d="M -7.5 -43 C -9 -36 -7.5 -27 -5.5 -21 L 5.5 -21 C 7.5 -27 9 -36 7.5 -43 C 3.5 -46 -3.5 -46 -7.5 -43 Z"
        fill={kit.jersey}
      />
      <rect x="-7" y="-32.5" width="14" height="3" rx="1.5" fill={kit.trim} />
      <circle cx="0" cy="-49" r="5.2" fill={SKIN} />
      <path d="M -6 -49.4 Q 0 -57.6 6 -49.4 Z" fill={kit.cap} />
      <path d="M 1 -50.6 L 9 -48.8 L 8.4 -47.4 L 1 -48.2" fill={kit.cap} />
      <path d="M -7 -40 L -15 -34 L -11 -26" fill="none" stroke={kit.jersey} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="-10.8" cy="-25" r="2.5" fill={SKIN} />
      <path d="M 7 -41 L 14 -50 L 10 -59" fill="none" stroke={kit.jersey} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9.6" cy="-61" r="2.6" fill={SKIN} />
      <circle cx="8.4" cy="-65" r="2.7" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.57" />
    </>
  );
}

function StillPlayer(props) {
  const { x, y, scale, pose, team } = props;
  const kit = TEAMS[team] ?? TEAMS.gold;

  let body;
  if (pose === 'batting') body = <Batter kit={kit} />;
  else if (pose === 'keeper') body = <Keeper kit={kit} />;
  else if (pose === 'bowler') body = <Bowler kit={kit} />;
  else body = <Fielder kit={kit} ready={pose === 'ready'} />;

  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cx="0" cy="2" rx="17" ry="4" fill="#000000" opacity="0.38" />
      {body}
    </g>
  );
}

function StillTower({ tower }) {
  const { x, y, baseX, baseY, tilt, scale } = tower;
  return (
    <g>
      <path d={`M ${baseX - 7} ${baseY} L ${x - 3} ${y + 28}`} stroke="#2a466c" strokeWidth={4.2 * scale} fill="none" />
      <path d={`M ${baseX + 7} ${baseY} L ${x + 3} ${y + 28}`} stroke="#2a466c" strokeWidth={4.2 * scale} fill="none" />
      <path d={`M ${baseX - 5} ${baseY - 46} L ${x + 2} ${y + 36}`} stroke="#223b5d" strokeWidth={3.2 * scale} fill="none" />
      <path d={`M ${baseX + 5} ${baseY - 46} L ${x - 2} ${y + 36}`} stroke="#223b5d" strokeWidth={3.2 * scale} fill="none" />
      <path d={`M ${x - 5} ${y + 22} L ${x + 5} ${y + 22}`} stroke="#3e5f88" strokeWidth={4 * scale} />
      <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${scale})`}>
        <ellipse rx="96" ry="72" fill="url(#kb3d-tower-glow)" opacity="0.9" />
        <rect x="-55" y="-23" width="110" height="46" rx="5" fill="#1b3050" stroke="#3e5f88" strokeWidth="2.2" />
        <rect x="-50" y="-18" width="100" height="36" rx="2.5" fill="#edf9ff" />
        <rect x="-50" y="-18" width="100" height="36" rx="2.5" fill="url(#kb3d-lamp)" />
        {[-6, 6].map((yPos) => (
          <line key={yPos} x1="-50" y1={yPos} x2="50" y2={yPos} stroke="#2a486e" strokeWidth="1.7" />
        ))}
        {LIGHT_COLUMNS.map((xPos) => (
          <line key={xPos} x1={xPos * 20} y1="-18" x2={xPos * 20} y2="18" stroke="#2a486e" strokeWidth="1.7" />
        ))}
        <rect x="-57" y="-2.2" width="114" height="4.4" rx="2.2" fill="#2b486f" />
        <path d="M -26 23 L 0 42 L 26 23" fill="none" stroke="#36577f" strokeWidth="5" strokeLinejoin="round" />
      </g>
    </g>
  );
}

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
        <linearGradient id="kb3d-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#01030a" />
          <stop offset="36%" stopColor="#041124" />
          <stop offset="66%" stopColor="#0a2445" />
          <stop offset="86%" stopColor="#12345a" />
          <stop offset="100%" stopColor="#08172c" />
        </linearGradient>
        <radialGradient id="kb3d-horizon" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#3b8ae8" stopOpacity="0.34" />
          <stop offset="55%" stopColor="#1d5eab" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#1d5eab" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="kb3d-warm-haze" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffb15f" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#ffb15f" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="kb3d-tower-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.8" />
          <stop offset="22%" stopColor="#d7efff" stopOpacity="0.48" />
          <stop offset="55%" stopColor="#6eb6ff" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#4b9eff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="kb3d-lamp" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
          <stop offset="55%" stopColor="#f2fbff" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#b9e0ff" stopOpacity="0.48" />
        </linearGradient>
        <linearGradient id="kb3d-beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d6efff" stopOpacity="0.36" />
          <stop offset="100%" stopColor="#78b9ff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="kb3d-facade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0f2544" />
          <stop offset="45%" stopColor="#08172d" />
          <stop offset="100%" stopColor="#040c18" />
        </linearGradient>
        <linearGradient id="kb3d-bowl" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#17375d" />
          <stop offset="45%" stopColor="#0d2340" />
          <stop offset="100%" stopColor="#071426" />
        </linearGradient>
        <linearGradient id="kb3d-field" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1e7848" />
          <stop offset="48%" stopColor="#196a3f" />
          <stop offset="100%" stopColor="#0d472a" />
        </linearGradient>
        <radialGradient id="kb3d-field-light" cx="50%" cy="48%" r="50%">
          <stop offset="0%" stopColor="#b7ffd0" stopOpacity="0.2" />
          <stop offset="48%" stopColor="#74d698" stopOpacity="0.07" />
          <stop offset="100%" stopColor="#031b0e" stopOpacity="0.34" />
        </radialGradient>
        <linearGradient id="kb3d-pitch" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a87e51" />
          <stop offset="45%" stopColor="#cf9f68" />
          <stop offset="100%" stopColor="#b58959" />
        </linearGradient>
        <linearGradient id="kb3d-led" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#1a6bd8" />
          <stop offset="18%" stopColor="#e8f4ff" />
          <stop offset="36%" stopColor="#ff9933" />
          <stop offset="52%" stopColor="#0f4fae" />
          <stop offset="68%" stopColor="#e8f4ff" />
          <stop offset="84%" stopColor="#138808" />
          <stop offset="100%" stopColor="#1a6bd8" />
        </linearGradient>
        <radialGradient id="kb3d-vignette" cx="50%" cy="46%" r="72%">
          <stop offset="52%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.62" />
        </radialGradient>
        <linearGradient id="kb3d-bottom" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#040b18" stopOpacity="0" />
          <stop offset="100%" stopColor="#030811" stopOpacity="0.86" />
        </linearGradient>
        <clipPath id="kb3d-field-clip">
          <ellipse cx="400" cy="360" rx="300" ry="142" />
        </clipPath>
        <filter id="kb3d-glow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <filter id="kb3d-beam-blur" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>

      <rect width="800" height="600" fill="url(#kb3d-sky)" />
      <ellipse cx="400" cy="318" rx="460" ry="190" fill="url(#kb3d-horizon)" />
      <ellipse cx="610" cy="330" rx="210" ry="110" fill="url(#kb3d-warm-haze)" />

      <g>
        {STARS.map((star) => (
          <circle
            key={star.id}
            cx={star.x}
            cy={star.y}
            r={star.r}
            fill="#dbeafe"
            opacity={star.opacity}
          />
        ))}
      </g>

      <g filter="url(#kb3d-beam-blur)" opacity="0.55">
        <path d="M 150 60 L 195 66 L 560 372 L 320 392 Z" fill="url(#kb3d-beam)" opacity="0.45" />
        <path d="M 650 60 L 605 66 L 240 372 L 480 392 Z" fill="url(#kb3d-beam)" opacity="0.45" />
        <path d="M 48 112 L 77 120 L 336 420 L 210 398 Z" fill="url(#kb3d-beam)" opacity="0.27" />
        <path d="M 752 112 L 723 120 L 464 420 L 590 398 Z" fill="url(#kb3d-beam)" opacity="0.27" />
      </g>

      <g>
        {STILL_TOWERS.map((tower) => (
          <StillTower key={tower.id} tower={tower} />
        ))}
      </g>

      <ellipse cx="400" cy="303" rx="385" ry="202" fill="#040b16" opacity="0.8" />
      <ellipse cx="400" cy="299" rx="381" ry="199" fill="url(#kb3d-facade)" stroke="#1e3859" strokeWidth="2.2" />
      <ellipse cx="400" cy="298" rx="371" ry="191" fill="#122a48" />
      <ellipse
        cx="400"
        cy="298"
        rx="369"
        ry="189"
        fill="none"
        stroke="url(#kb3d-led)"
        strokeWidth="5"
        opacity="0.84"
      />
      <ellipse cx="400" cy="300" rx="360" ry="183" fill="#0b1d36" stroke="#203e63" strokeWidth="2" />
      <ellipse cx="400" cy="303" rx="348" ry="178" fill="url(#kb3d-bowl)" />

      <g fill="none" strokeLinecap="round">
        {CROWD_ROWS.map((row, index) => (
          <g key={index}>
            <ellipse cx="400" cy={row.cy} rx={row.rx} ry={row.ry} stroke="#183453" strokeWidth="8.6" />
            <ellipse
              cx="400"
              cy={row.cy}
              rx={row.rx}
              ry={row.ry}
              stroke="#dbeafe"
              strokeWidth="4.5"
              strokeDasharray="1.1 7.5"
              strokeDashoffset={index * 2.8}
              opacity="0.86"
            />
            <ellipse
              cx="400"
              cy={row.cy}
              rx={row.rx}
              ry={row.ry}
              stroke="#60a5fa"
              strokeWidth="4.6"
              strokeDasharray="1.1 11.8"
              strokeDashoffset={index * 3.7 + 4}
              opacity="0.95"
            />
            <ellipse
              cx="400"
              cy={row.cy}
              rx={row.rx}
              ry={row.ry}
              stroke="#fbbf24"
              strokeWidth="4.2"
              strokeDasharray="1 17.5"
              strokeDashoffset={index * 2.1 + 7}
              opacity="0.8"
            />
            <ellipse
              cx="400"
              cy={row.cy}
              rx={row.rx}
              ry={row.ry}
              stroke="#34d399"
              strokeWidth="4.1"
              strokeDasharray="0.9 23"
              strokeDashoffset={index * 3 + 2}
              opacity="0.6"
            />
          </g>
        ))}
      </g>

      <g>
        <ellipse
          cx="400"
          cy="352"
          rx="314"
          ry="155"
          fill="none"
          stroke="#041019"
          strokeWidth="13"
        />
        <ellipse
          cx="400"
          cy="350"
          rx="312"
          ry="154"
          fill="none"
          stroke="url(#kb3d-led)"
          strokeWidth="9"
          opacity="0.92"
        />
        <ellipse
          cx="400"
          cy="350"
          rx="312"
          ry="154"
          fill="none"
          stroke="#071426"
          strokeWidth="2.2"
          strokeDasharray="4 9"
          opacity="0.55"
        />
      </g>

      <ellipse cx="400" cy="362" rx="300" ry="142" fill="#04120b" opacity="0.6" />
      <ellipse cx="400" cy="360" rx="300" ry="142" fill="url(#kb3d-field)" />
      <g clipPath="url(#kb3d-field-clip)">
        {Array.from({ length: 14 }, (_, index) => (
          <rect
            key={index}
            x={98 + index * 43.5}
            y="212"
            width="43.5"
            height="304"
            fill={index % 2 === 0 ? '#8ff0ad' : '#031b0e'}
            opacity={index % 2 === 0 ? 0.055 : 0.06}
          />
        ))}
        <ellipse cx="400" cy="352" rx="185" ry="86" fill="url(#kb3d-field-light)" />
      </g>
      <ellipse cx="400" cy="363" rx="289" ry="133" fill="none" stroke="#000000" strokeWidth="5" opacity="0.24" />
      <ellipse cx="400" cy="360" rx="288" ry="132" fill="none" stroke="#f8fafc" strokeWidth="3.2" opacity="0.94" />
      <ellipse
        cx="400"
        cy="360"
        rx="167"
        ry="78"
        fill="none"
        stroke="#f8fafc"
        strokeWidth="2"
        strokeDasharray="7 9"
        opacity="0.32"
      />

      <path d="M 381 245 L 419 245 L 452 480 L 348 480 Z" fill="url(#kb3d-pitch)" />
      <path d="M 381 245 L 348 480" stroke="#6b4d2f" strokeWidth="1.4" opacity="0.5" />
      <path d="M 419 245 L 452 480" stroke="#6b4d2f" strokeWidth="1.4" opacity="0.5" />
      <path d="M 389 250 L 407 250 L 422 470 L 377 470 Z" fill="#f2d5a8" opacity="0.09" />
      <path d="M 388 290 L 412 290 L 429 442 L 371 442 Z" fill="#f0d1a2" opacity="0.08" />

      <g stroke="#f8fafc" fill="none" strokeLinecap="round">
        <line x1="372" y1="279" x2="428" y2="279" strokeWidth="1.7" opacity="0.85" />
        <line x1="385" y1="278" x2="381" y2="254" strokeWidth="1.25" opacity="0.8" />
        <line x1="415" y1="278" x2="419" y2="254" strokeWidth="1.25" opacity="0.8" />
        <line x1="386" y1="262" x2="414" y2="262" strokeWidth="1.2" opacity="0.75" />

        <line x1="358" y1="459" x2="442" y2="459" strokeWidth="2" opacity="0.8" />
        <line x1="346" y1="436" x2="454" y2="436" strokeWidth="2.3" opacity="0.92" />
        <line x1="356" y1="436" x2="352" y2="473" strokeWidth="1.9" opacity="0.85" />
        <line x1="444" y1="436" x2="448" y2="473" strokeWidth="1.9" opacity="0.85" />
      </g>

      <g stroke="#f4f7fb" strokeLinecap="round" fill="none">
        <line x1="396" y1="262" x2="396" y2="246" strokeWidth="1.6" />
        <line x1="400" y1="262" x2="400" y2="246" strokeWidth="1.6" />
        <line x1="404" y1="262" x2="404" y2="246" strokeWidth="1.6" />
        <line x1="394" y1="246" x2="406" y2="246" stroke="#f3d7a5" strokeWidth="1.3" />

        <line x1="395.5" y1="459" x2="395.5" y2="415" strokeWidth="2.3" />
        <line x1="400" y1="459" x2="400" y2="415" strokeWidth="2.3" />
        <line x1="404.5" y1="459" x2="404.5" y2="415" strokeWidth="2.3" />
        <line x1="393" y1="414.5" x2="407" y2="414.5" stroke="#f3d7a5" strokeWidth="1.9" />
      </g>

      {STILL_PLAYERS.map((player) => (
        <StillPlayer key={player.id} {...player} />
      ))}

      <rect width="800" height="600" fill="url(#kb3d-vignette)" />
      <rect y="440" width="800" height="160" fill="url(#kb3d-bottom)" />
    </svg>
  );
}
