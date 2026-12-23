import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import MatchCentreSection from '../components/home/MatchCentreSection.jsx';

export default function MatchPage() {
  const { id } = useParams();

  return (
    <div className="pb-10">
      <div className="container-page pt-6 sm:pt-8">
        <Link to="/#match-centre" className="btn-ghost -ml-3">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All matches
        </Link>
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
