import { Link } from 'react-router-dom';
import { LogOut, Radio } from 'lucide-react';
import ApiStatusBadge from './ApiStatusBadge.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

export default function Header({ health }) {
  const { user, status, logout } = useAuth();

  return (
    <header className="glass sticky top-0 z-40 border-b border-white/10">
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
            <span className="font-display text-xl font-bold uppercase tracking-wide text-white">
              Krikbuzz
            </span>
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

          <ApiStatusBadge health={health} className="hidden md:inline-flex" />

          {user ? (
            <div className="flex items-center gap-2">
              <span className="hidden max-w-[8rem] truncate text-sm font-medium text-slate-200 sm:inline">
                {user.name}
              </span>
              {user.role === 'admin' ? (
                <span className="rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300 ring-1 ring-inset ring-amber-400/30">
                  Admin
                </span>
              ) : null}
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-pitch-500/40 hover:bg-white/10"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Log out
              </button>
            </div>
          ) : status === 'verifying' ? (
            <span className="text-xs text-slate-400" role="status">
              Checking session…
            </span>
          ) : (
            <div className="flex items-center gap-1.5">
              <Link
                to="/login"
                className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-200 transition hover:bg-white/5 hover:text-white"
              >
                Log in
              </Link>
              <Link
                to="/signup"
                className="rounded-lg bg-pitch-500 px-2.5 py-1.5 text-sm font-semibold text-night-950 transition hover:bg-pitch-400"
              >
                Sign up
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
