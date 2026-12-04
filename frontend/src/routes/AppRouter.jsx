import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, PublicOnlyRoute } from '../components/auth/RouteGuards';
import { AppLayout } from '../components/layout';
import { DashboardPage } from '../pages/DashboardPage';
import { InterviewHistoryPage } from '../pages/InterviewHistoryPage';
import { InterviewResultPage } from '../pages/InterviewResultPage';
import { InterviewSessionPage } from '../pages/InterviewSessionPage';
import { LoginPage } from '../pages/LoginPage';
import { PracticeSetupPage } from '../pages/PracticeSetupPage';
import { ProfilePage } from '../pages/ProfilePage';
import { RegisterPage } from '../pages/RegisterPage';
import { SettingsPage } from '../pages/SettingsPage';
import { PerformancePage } from '../pages/PerformancePage';

/**
 * Central application router with public auth routes and protected AppLayout shell.
 */
export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PublicOnlyRoute />}>
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="practice" element={<PracticeSetupPage />} />
            <Route path="interview" element={<InterviewSessionPage />} />
            <Route path="results" element={<InterviewResultPage />} />
            <Route path="results/:sessionId" element={<InterviewResultPage />} />
            <Route path="history" element={<InterviewHistoryPage />} />
            <Route path="performance" element={<PerformancePage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
