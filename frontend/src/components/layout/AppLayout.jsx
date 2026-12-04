import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Button, Modal } from '../ui';
import { useAuth } from '../../context/AuthContext';
import { useDisclosure } from '../../hooks/useDisclosure';
import { getInitials } from '../../services/localPreferences';
import { Topbar } from './Topbar';

/**
 * Authenticated application layout with horizontal topbar navigation and full-width content area.
 */
export function AppLayout() {
  const notificationsModal = useDisclosure(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const [profile, setProfile] = useState(() => ({
    initials: getInitials(user?.full_name || ''),
    name: user?.full_name || 'Student',
    role: user?.email || '',
  }));

  useEffect(() => {
    setProfile({
      initials: getInitials(user?.full_name || ''),
      name: user?.full_name || 'Student',
      role: user?.email || '',
    });
  }, [user]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-[#F7F7F4] text-[#252525]">
      <Topbar
        onNotificationClick={notificationsModal.open}
        isSettingsActive={pathname === '/settings'}
        onNavigateSettings={() => navigate('/settings')}
        onNavigateProfile={() => navigate('/profile')}
        onLogout={handleLogout}
        profile={profile}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>

      <Modal
        open={notificationsModal.isOpen}
        onClose={notificationsModal.close}
        title="Notifications"
        description="Recent updates from your VocalMerit workspace"
        footer={
          <Button variant="secondary" size="sm" onClick={notificationsModal.close}>
            Close
          </Button>
        }
      >
        <p className="text-sm text-[#737373]">
          You are all caught up. Session updates and reminders will appear here.
        </p>
      </Modal>
    </div>
  );
}
