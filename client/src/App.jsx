import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { useState } from 'react';
import Layout from './components/common/Layout.jsx';
import HomePage from './pages/HomePage.jsx';
import MatchPage from './pages/MatchPage.jsx';
import ExternalMatchPage from './pages/ExternalMatchPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SignupPage from './pages/SignupPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import PlayersPage from './pages/PlayersPage.jsx';
import PlayerProfilePage from './pages/PlayerProfilePage.jsx';
import TournamentsPage from './pages/TournamentsPage.jsx';
import TournamentDetailPage from './pages/TournamentDetailPage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import IntelligencePage from './pages/IntelligencePage.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import IntroVideo, { hasIntroPlayed } from './components/IntroVideo.jsx';

const OPENING_PATHS = new Set(['/', '/login', '/signup']);

function shouldShowIntro() {
  if (typeof window === 'undefined') return false;
  if (hasIntroPlayed()) return false;
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  return OPENING_PATHS.has(pathname);
}

export default function App() {
  const [introComplete, setIntroComplete] = useState(() => !shouldShowIntro());

  return (
    <>
      <div
        className={`krikbuzz-app-shell ${
          introComplete ? 'krikbuzz-app-shell--intro-revealing' : 'krikbuzz-app-shell--intro-pending'
        }`}
        inert={!introComplete}
      >
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <AuthProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<HomePage />} />
                <Route path="match/:id" element={<MatchPage />} />
                <Route path="external-match/:id" element={<ExternalMatchPage />} />
                <Route path="login" element={<LoginPage />} />
                <Route path="signup" element={<SignupPage />} />
                <Route path="players" element={<PlayersPage />} />
                <Route path="players/:name" element={<PlayerProfilePage />} />
                <Route path="tournaments" element={<TournamentsPage />} />
                <Route path="tournaments/:id" element={<TournamentDetailPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="intelligence" element={<IntelligencePage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </AuthProvider>
        </BrowserRouter>
      </div>
      {!introComplete ? <IntroVideo onComplete={() => setIntroComplete(true)} /> : null}
    </>
  );
}
