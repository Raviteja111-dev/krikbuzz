import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ExternalMatchDetail from '../components/home/ExternalMatchDetail.jsx';

export default function ExternalMatchPage() {
  const { id } = useParams();

  return (
    <div className="pb-10">
      <div className="container-page pt-6 sm:pt-8">
        <Link to="/#real-matches" className="btn-ghost -ml-3">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All real matches
        </Link>
      </div>
      <ExternalMatchDetail key={id} matchId={id} />
    </div>
  );
}
