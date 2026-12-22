import { Link } from 'react-router-dom';
import { Radio } from 'lucide-react';
import ApiStatusBadge from './ApiStatusBadge.jsx';

export default function Header({ health }) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-night-950/85 backdrop-blur">
      <div className="container-page flex h-16 items-center justify-between gap-3">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2.5 rounded-lg py-1"
          aria-label="Krikbuzz Live home"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-pitch-500 text-night-950 shadow-lg shadow-pitch-500/20">
            <Radio className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="flex items-baseline gap-1.5">
            <span className="text-lg font-bold tracking-tight text-white">Krikbuzz</span>
            <span className="rounded-md bg-pitch-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-pitch-300 ring-1 ring-inset ring-pitch-500/30">
              Live
            </span>
          </span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-2">
          <ul className="hidden items-center gap-1 sm:flex">
            <li>
              <a
                href="/#match-centre"
                className="rounded-lg px-2.5 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
              >
                Match centre
              </a>
            </li>
            <li>
              <a
                href="/#features"
                className="rounded-lg px-2.5 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
              >
                Features
              </a>
            </li>
          </ul>
          <ApiStatusBadge health={health} />
        </nav>
      </div>
    </header>
  );
}
