import { useOutletContext } from 'react-router-dom';
import Hero from '../components/home/Hero.jsx';
import MatchCentreSection from '../components/home/MatchCentreSection.jsx';
import FeatureGrid from '../components/home/FeatureGrid.jsx';
import ServiceStatus from '../components/home/ServiceStatus.jsx';

export default function HomePage() {
  const { health } = useOutletContext() ?? {};

  return (
    <>
      <Hero />
      <MatchCentreSection />
      <FeatureGrid />
      <ServiceStatus health={health} />
    </>
  );
}
