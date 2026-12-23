/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      screens: {
        xs: '420px',
      },
      colors: {
        night: {
          975: '#04060d',
          950: '#070b14',
          925: '#090f1c',
          900: '#0b1220',
          850: '#0e1628',
          800: '#131d33',
          750: '#17243d',
          700: '#1d2b47',
          600: '#26385c',
        },
        pitch: {
          100: '#dcfce7',
          200: '#bbf7d0',
          300: '#86efac',
          400: '#4ade80',
          500: '#22c55e',
          600: '#16a34a',
          700: '#15803d',
          800: '#166534',
          900: '#14532d',
        },
        signal: {
          cyan: '#22d3ee',
          blue: '#38bdf8',
          violet: '#a78bfa',
          amber: '#fbbf24',
          orange: '#fb923c',
          rose: '#fb7185',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Barlow Condensed', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        score: [
          'clamp(3.25rem, 12vw, 6.5rem)',
          {
            lineHeight: '0.82',
            letterSpacing: '-0.03em',
            fontVariantNumeric: 'tabular-nums lining-nums',
          },
        ],
        'score-sm': [
          'clamp(2.25rem, 8vw, 3.75rem)',
          {
            lineHeight: '0.85',
            letterSpacing: '-0.02em',
            fontVariantNumeric: 'tabular-nums lining-nums',
          },
        ],
      },
      letterSpacing: {
        broadcast: '0.22em',
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(34, 197, 94, 0.25), 0 18px 50px -20px rgba(34, 197, 94, 0.35)',
        panel:
          '0 24px 60px -32px rgba(0, 0, 0, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.04)',
        'glow-cyan':
          '0 0 0 1px rgba(34, 211, 238, 0.25), 0 18px 50px -22px rgba(34, 211, 238, 0.4)',
        score: '0 18px 45px -22px rgba(74, 222, 128, 0.55)',
        inset: 'inset 0 1px 0 rgba(255, 255, 255, 0.06)',
      },
      backgroundImage: {
        'stadium-light':
          'radial-gradient(75% 55% at 50% 0%, rgba(34, 197, 94, 0.18), transparent 70%), radial-gradient(45% 35% at 85% 10%, rgba(56, 189, 248, 0.12), transparent 70%)',
        'pitch-grid':
          'linear-gradient(to right, rgba(255, 255, 255, 0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.04) 1px, transparent 1px)',
        sheen:
          'linear-gradient(110deg, transparent 25%, rgba(255, 255, 255, 0.08) 50%, transparent 75%)',
        'card-spot':
          'radial-gradient(120% 90% at 100% 0%, rgba(34, 197, 94, 0.09), transparent 55%)',
      },
      backgroundSize: {
        grid: '44px 44px',
      },
      transitionTimingFunction: {
        'out-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        'pulse-dot': {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.45', transform: 'scale(0.85)' },
        },
        rise: {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '200% 0' },
          '100%': { backgroundPosition: '-200% 0' },
        },
        sweep: {
          '0%': { transform: 'translateX(-120%)' },
          '100%': { transform: 'translateX(220%)' },
        },
        'score-pop': {
          '0%': { transform: 'scale(1)' },
          '35%': { transform: 'scale(1.08)' },
          '100%': { transform: 'scale(1)' },
        },
        flicker: {
          '0%, 100%': { opacity: '1' },
          '42%': { opacity: '0.72' },
          '46%': { opacity: '1' },
          '62%': { opacity: '0.84' },
        },
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        scan: {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(100%)' },
        },
      },
      animation: {
        'pulse-dot': 'pulse-dot 2s ease-in-out infinite',
        rise: 'rise 0.45s cubic-bezier(0.16, 1, 0.3, 1) both',
        shimmer: 'shimmer 2.4s linear infinite',
        sweep: 'sweep 1.4s cubic-bezier(0.16, 1, 0.3, 1)',
        'score-pop': 'score-pop 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
        flicker: 'flicker 4s ease-in-out infinite',
        marquee: 'marquee 28s linear infinite',
        scan: 'scan 3.2s linear infinite',
      },
    },
  },
  plugins: [],
};
