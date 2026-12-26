import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="border-t border-white/10 bg-india-navy text-slate-300">
      <div className="container-page flex flex-col gap-6 py-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <img
            src="/icons/logo.jpg"
            alt=""
            className="h-9 w-auto rounded-lg object-contain"
            aria-hidden="true"
          />
          <div>
            <p className="font-display text-lg font-bold uppercase tracking-wide text-white">
              Krikbuzz Live
            </p>
            <p className="text-xs text-slate-400">
              © {new Date().getFullYear()} Krikbuzz Live. Built for every ball.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-400">
          <Link to="/#match-centre" className="transition hover:text-white">
            Match centre
          </Link>
          <Link to="/#real-matches" className="transition hover:text-white">
            Real scores
          </Link>
          <Link to="/#features" className="transition hover:text-white">
            Features
          </Link>
          <span className="hidden h-4 w-px bg-white/15 sm:inline" aria-hidden="true" />
          <span>
            Demo match id{' '}
            <code className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200">demo</code>
          </span>
        </div>
      </div>
    </footer>
  );
}
