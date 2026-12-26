/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      screens: {
        xs: '420px',
      },
      colors: {
        india: {
          navy: '#071B35',
          blue: '#1456A0',
          'blue-bright': '#2E7BD6',
          deep: '#0B2B50',
          saffron: '#FF9933',
          green: '#138808',
          light: '#F7F9FC',
          muted: '#64748B',
          line: '#E2E8F0',
        },
        night: {
          975: '#04060d',
          950: '#07101d',
          925: '#0a1627',
          900: '#0d1c31',
          850: '#11243d',
          800: '#162d4b',
          750: '#1c3759',
          700: '#23446c',
          600: '#2f5886',
        },
        pitch: {
          50: '#effdf5',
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
          cyan: '#06b6d4',
          blue: '#0ea5e9',
          violet: '#8b5cf6',
          amber: '#f59e0b',
          orange: '#f97316',
          rose: '#f43f5e',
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
        glow: '0 0 0 1px rgba(22, 163, 74, 0.18), 0 22px 55px -28px rgba(22, 163, 74, 0.45)',
        panel:
          '0 1px 2px rgba(15, 23, 42, 0.04), 0 18px 45px -30px rgba(15, 23, 42, 0.28)',
        'glow-cyan':
          '0 0 0 1px rgba(6, 182, 212, 0.18), 0 22px 55px -28px rgba(6, 182, 212, 0.4)',
        score: '0 18px 45px -22px rgba(22, 163, 74, 0.4)',
        inset: 'inset 0 1px 0 rgba(255, 255, 255, 0.08)',
        lift: '0 24px 55px -28px rgba(15, 23, 42, 0.32)',
        hero: '0 36px 90px -48px rgba(3, 12, 28, 0.85)',
      },
      backgroundImage: {
        'stadium-light':
          'radial-gradient(75% 55% at 50% 0%, rgba(34, 197, 94, 0.16), transparent 70%), radial-gradient(45% 35% at 85% 10%, rgba(56, 189, 248, 0.1), transparent 70%)',
        'pitch-grid':
          'linear-gradient(to right, rgba(255, 255, 255, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.06) 1px, transparent 1px)',
        sheen:
          'linear-gradient(110deg, transparent 25%, rgba(255, 255, 255, 0.08) 50%, transparent 75%)',
        'card-spot':
          'radial-gradient(120% 90% at 100% 0%, rgba(20, 86, 160, 0.08), transparent 55%)',
        'hero-navy':
          'linear-gradient(112deg, #071B35 0%, #0B2B50 52%, #1456A0 128%)',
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
