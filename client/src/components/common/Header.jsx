import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, LogOut, Menu, X } from 'lucide-react';
import ApiStatusBadge from './ApiStatusBadge.jsx';
import NotificationBell from './NotificationBell.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const NAV_LINKS = [
  { href: '/#match-centre', label: 'Match centre' },
  { href: '/#real-matches', label: 'Real scores' },
  { to: '/players', label: 'Players' },
  { to: '/tournaments', label: 'Tournaments' },
  { to: '/intelligence', label: 'Cricket AI' },
  { href: '/#features', label: 'Features' },
];

export default function Header({ health }) {
  const { user, status, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="sticky top-0 z-40 border-b border-india-line bg-white/95 shadow-[0_6px_30px_-26px_rgba(7,27,53,0.65)] backdrop-blur-md">
      <div className="bg-india-navy text-slate-200">
        <div className="container-page flex h-9 items-center justify-between gap-3 text-[11px] font-medium">
          <div className="flex min-w-0 items-center gap-2">
            <span className="live-dot h-1.5 w-1.5 shrink-0" aria-hidden="true" />
            <span className="truncate font-semibold uppercase tracking-[0.18em] text-white">
              Live cricket
            </span>
            <span className="hidden text-white/25 sm:inline" aria-hidden="true">
              |
            </span>
            <span className="hidden truncate text-slate-300 sm:inline">
              Ball by ball · Demo match centre · Real CricketData scores
            </span>
          </div>
          <ApiStatusBadge health={health} className="shrink-0" />
        </div>
      </div>

      <div className="container-page flex h-16 items-center justify-between gap-2">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2.5 rounded-lg py-1"
          aria-label="Krikbuzz Live home"
        >
          <img
            src="/icons/logo.jpg"
            alt=""
            className="h-10 w-auto object-contain"
            aria-hidden="true"
          />
          <span className="flex flex-col leading-none">
            <span className="font-display text-2xl font-extrabold uppercase leading-none tracking-wide text-india-navy sm:text-[26px]">
              Krikbuzz
            </span>
            <span className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.24em] text-india-blue">
              Live cricket
            </span>
          </span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-1.5">
          <ul className="hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((link) => (
              <li key={link.to ?? link.href}>
                {link.to ? (
                  <Link
                    to={link.to}
                    className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-india-blue/5 hover:text-india-blue focus-visible:bg-india-blue/5 focus-visible:text-india-blue"
                  >
                    {link.label}
                  </Link>
                ) : (
                  <a
                    href={link.href}
                    className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-india-blue/5 hover:text-india-blue focus-visible:bg-india-blue/5 focus-visible:text-india-blue"
                  >
                    {link.label}
                  </a>
                )}
              </li>
            ))}
          </ul>

          <span className="mx-1 hidden h-6 w-px bg-india-line lg:block" aria-hidden="true" />

          {user ? (
            <div className="flex items-center gap-2">
              <NotificationBell />
              <span className="hidden max-w-[9rem] truncate text-sm font-semibold text-india-navy sm:inline">
                {user.name}
              </span>
              {user.role === 'admin' ? (
                <span className="hidden rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700 ring-1 ring-inset ring-amber-200 sm:inline-flex">
                  Admin
                </span>
              ) : null}
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-india-line bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-india-blue/40 hover:bg-india-blue/5 hover:text-india-blue"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Log out
              </button>
            </div>
          ) : status === 'verifying' ? (
            <span className="text-xs text-slate-500" role="status">
              Checking session…
            </span>
          ) : (
            <div className="flex items-center gap-1.5">
              <Link
                to="/login"
                className="hidden rounded-lg px-2.5 py-1.5 text-sm font-semibold text-slate-700 transition hover:bg-india-blue/5 hover:text-india-blue min-[380px]:inline-flex"
              >
                Log in
              </Link>
              <Link
                to="/signup"
                className="rounded-lg bg-india-blue px-3 py-1.5 text-sm font-semibold text-white shadow-sm shadow-india-blue/25 transition hover:bg-india-blue-bright"
              >
                Sign up
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="mobile-primary-nav"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-india-line bg-white text-india-navy transition hover:border-india-blue/40 hover:bg-india-blue/5 hover:text-india-blue lg:hidden"
          >
            {menuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </nav>
      </div>

      {menuOpen ? (
        <div id="mobile-primary-nav" className="border-t border-india-line bg-white lg:hidden">
          <nav aria-label="Mobile" className="container-page flex flex-col gap-1 py-3">
            {NAV_LINKS.map((link) =>
              link.to ? (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={closeMenu}
                  className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-india-blue/5 hover:text-india-blue"
                >
                  {link.label}
                  <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                </Link>
              ) : (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={closeMenu}
                  className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-india-blue/5 hover:text-india-blue"
                >
                  {link.label}
                  <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                </a>
              ),
            )}
            {!user && status !== 'verifying' ? (
              <div className="mt-2 flex items-center gap-2 border-t border-india-line pt-3">
                <Link to="/login" onClick={closeMenu} className="btn-secondary flex-1 justify-center">
                  Log in
                </Link>
                <Link to="/signup" onClick={closeMenu} className="btn-primary flex-1 justify-center">
                  Sign up
                </Link>
              </div>
            ) : null}
          </nav>
        </div>
      ) : null}
    </header>
  );
}
