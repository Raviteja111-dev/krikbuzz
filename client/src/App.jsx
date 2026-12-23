import { BrowserRouter, Route, Routes } from 'react-router-dom';
import Layout from './components/common/Layout.jsx';
import HomePage from './pages/HomePage.jsx';
import MatchPage from './pages/MatchPage.jsx';
import ExternalMatchPage from './pages/ExternalMatchPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SignupPage from './pages/SignupPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import { AuthProvider } from './context/AuthContext.jsx';

export default function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="match/:id" element={<MatchPage />} />
            <Route path="external-match/:id" element={<ExternalMatchPage />} />
            <Route path="login" element={<LoginPage />} />
            <Route path="signup" element={<SignupPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
