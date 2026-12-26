import { Outlet } from 'react-router-dom';
import Header from './Header.jsx';
import Footer from './Footer.jsx';
import { useApiHealth } from '../../hooks/useApiHealth.js';

export default function Layout() {
  const health = useApiHealth();

  return (
    <div className="flex min-h-dvh flex-col bg-transparent">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <Header health={health} />
      <main id="main-content" tabIndex={-1} className="flex-1">
        <Outlet context={{ health }} />
      </main>
      <Footer />
    </div>
  );
}
