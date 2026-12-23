import { useOutletContext } from 'react-router-dom';
import Hero from '../components/home/Hero.jsx';
import MatchHubSection from '../components/home/MatchHubSection.jsx';
import ExternalMatchesSection from '../components/home/ExternalMatchesSection.jsx';
import FeatureGrid from '../components/home/FeatureGrid.jsx';
import ServiceStatus from '../components/home/ServiceStatus.jsx';

export default function HomePage() {
  const { health } = useOutletContext() ?? {};

  return (
    <>
      <Hero />
      <MatchHubSection />
      <ExternalMatchesSection />
      <FeatureGrid />
      <ServiceStatus health={health} />
    </>
  );
}
