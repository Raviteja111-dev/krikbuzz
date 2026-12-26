import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import MatchCentreSection from '../components/home/MatchCentreSection.jsx';

export default function MatchPage() {
  const { id } = useParams();

  return (
    <div className="pb-12">
      <div className="border-b border-white/10 bg-india-navy text-white">
        <div className="container-page flex flex-wrap items-center justify-between gap-3 py-3">
          <Link
            to="/#match-centre"
            className="inline-flex items-center gap-2 rounded-lg text-sm font-semibold text-slate-200 transition hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            All matches
          </Link>
          <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-india-saffron">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse-dot" aria-hidden="true" />
            Krikbuzz match centre
          </span>
        </div>
      </div>
      <MatchCentreSection
        key={id}
        matchId={id}
        eyebrow="Live match centre"
        title="Match details"
      />
    </div>
  );
}
