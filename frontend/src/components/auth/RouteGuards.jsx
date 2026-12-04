import { Loader2 } from 'lucide-react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F7F4] px-4">
      <div className="flex items-center gap-2.5 rounded-[8px] border border-[#E7E7E2] bg-white px-4 py-3 text-sm text-[#737373] shadow-[var(--shadow-card)]">
        <Loader2 className="h-4 w-4 animate-spin text-[#47796D]" aria-hidden="true" />
        <span>Verifying your session...</span>
      </div>
    </div>
  );
}

/**
 * Protects private application routes; redirects unauthenticated users to /login.
 */
export function ProtectedRoute() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AuthLoadingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}

/**
 * Prevents authenticated users from viewing /login or /register; redirects to dashboard.
 */
export function PublicOnlyRoute() {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <AuthLoadingScreen />;
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
