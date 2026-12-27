import { BrainCircuit } from 'lucide-react';
import CricketIntelligencePanel from '../components/intelligence/CricketIntelligencePanel.jsx';

export default function IntelligencePage() {
  return (
    <section className="container-page py-8 sm:py-12" aria-labelledby="intelligence-page-heading">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-100">
          <BrainCircuit className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <p className="eyebrow">Gemini cricket intelligence</p>
          <h1 id="intelligence-page-heading" className="section-title mt-1">
            Cricket Intelligence
          </h1>
        </div>
      </div>
      <p className="mt-3 max-w-3xl text-sm text-slate-500">
        Ask about live matches, completed results, fixtures, points tables, stored player profiles and
        general cricket rules or terminology. Answers cite stored data, mark calculated tables as
        unofficial, and say when data is unavailable instead of guessing.
      </p>

      <div className="mt-6 max-w-4xl">
        <CricketIntelligencePanel />
      </div>

      <div className="mt-5 grid max-w-4xl gap-3 sm:grid-cols-3">
        <div className="card p-4 text-xs text-slate-500">
          <p className="font-semibold text-slate-800">Live and historical matches</p>
          <p className="mt-1">Scores, results, venues, fixtures and match context from stored records.</p>
        </div>
        <div className="card p-4 text-xs text-slate-500">
          <p className="font-semibold text-slate-800">Players and tournaments</p>
          <p className="mt-1">Stored batting and bowling aggregates plus calculated points tables.</p>
        </div>
        <div className="card p-4 text-xs text-slate-500">
          <p className="font-semibold text-slate-800">General cricket knowledge</p>
          <p className="mt-1">Rules and terminology from a verified Krikbuzz reference set.</p>
        </div>
      </div>
    </section>
  );
}
