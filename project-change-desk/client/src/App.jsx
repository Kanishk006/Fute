// Defines which page is shown for which URL.
//  - Public pages (landing, login) use PublicLayout.
//  - Signed-in pages use AppLayout (sidebar navigation) inside ProtectedRoute.
//  - The Team page is limited to admins (the API enforces this too).
import { Routes, Route } from 'react-router-dom';
import { useAuth } from './context/useAuth.js';
import AppLayout from './components/layout/AppLayout.jsx';
import PublicLayout from './components/layout/PublicLayout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import LandingPage from './pages/LandingPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import ProjectsPage from './pages/ProjectsPage.jsx';
import ProjectDetailPage from './pages/ProjectDetailPage.jsx';
import ReviewQueuePage from './pages/ReviewQueuePage.jsx';
import ApprovedFeedPage from './pages/ApprovedFeedPage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import TeamPage from './pages/TeamPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

export default function App() {
  const { isAuthenticated } = useAuth();
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:projectId" element={<ProjectDetailPage />} />
          <Route path="/reviews" element={<ReviewQueuePage />} />
          <Route path="/approved" element={<ApprovedFeedPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route element={<ProtectedRoute roles={['admin']} />}>
            <Route path="/team" element={<TeamPage />} />
          </Route>
        </Route>
      </Route>

      {/* Unknown URLs: inside the app frame when signed in, public frame otherwise. */}
      <Route element={isAuthenticated ? <AppLayout /> : <PublicLayout />}>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
