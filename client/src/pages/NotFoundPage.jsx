import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="container-page flex flex-col items-start py-20">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-pitch-400">404</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
        This page is out of bounds
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-400">
        The page you&apos;re looking for doesn&apos;t exist. Head back to the match centre.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-pitch-500 px-4 py-2.5 text-sm font-semibold text-night-950 transition hover:bg-pitch-400"
      >
        Back to home
      </Link>
    </div>
  );
}
