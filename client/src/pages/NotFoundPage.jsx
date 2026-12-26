import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="container-page flex flex-col items-start py-20">
      <p className="font-display text-6xl font-bold leading-none text-pitch-600">404</p>
      <h1 className="mt-4 font-display text-4xl font-bold uppercase tracking-wide text-slate-900 sm:text-5xl">
        This page is out of bounds
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-500">
        The page you&apos;re looking for doesn&apos;t exist. Head back to the match centre.
      </p>
      <Link to="/" className="btn-primary mt-6">
        Back to home
      </Link>
    </div>
  );
}
