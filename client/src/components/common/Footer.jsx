export default function Footer() {
  return (
    <footer className="border-t border-white/10 bg-night-950">
      <div className="container-page flex flex-col gap-2 py-6 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
        <p>© {new Date().getFullYear()} Krikbuzz Live. Built for every ball.</p>
        <p>
          Demo match id{' '}
          <code className="rounded bg-white/5 px-1.5 py-0.5 text-slate-300">demo</code>
        </p>
      </div>
    </footer>
  );
}
