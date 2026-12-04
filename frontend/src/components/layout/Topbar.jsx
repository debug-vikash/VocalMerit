import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CircleUser,
  LogOut,
  Menu,
  Mic,
  Settings,
  User,
  X,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { PRIMARY_NAV_ITEMS } from '../../data/navigation';

/**
 * Horizontal application header with VocalMerit branding, primary navigation links,
 * responsive mobile menu, notification bell, settings link, and profile dropdown.
 */
export function Topbar({
  onNotificationClick,
  isSettingsActive = false,
  onNavigateSettings,
  onNavigateProfile,
  onLogout,
  profile,
}) {
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const profileDropdownRef = useRef(null);
  const headerRef = useRef(null);

  useEffect(() => {
    if (!profileMenuOpen && !mobileNavOpen) return undefined;

    const handlePointerDown = (event) => {
      if (
        profileMenuOpen &&
        profileDropdownRef.current &&
        !profileDropdownRef.current.contains(event.target)
      ) {
        setProfileMenuOpen(false);
      }
      if (
        mobileNavOpen &&
        headerRef.current &&
        !headerRef.current.contains(event.target)
      ) {
        setMobileNavOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
        setMobileNavOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen, mobileNavOpen]);

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-30 border-b border-[#E7E7E2] bg-white"
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Left: VocalMerit logo & name */}
        <NavLink
          to="/"
          onClick={() => setMobileNavOpen(false)}
          className="flex shrink-0 items-center gap-2.5 rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47796D]/30"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-[6px] bg-[#47796D] text-white">
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.02em] text-[#252525]">
            VocalMerit
          </span>
        </NavLink>

        {/* Center: Desktop horizontal navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-1"
        >
          {PRIMARY_NAV_ITEMS.map(({ label, to, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                [
                  'inline-flex items-center gap-2 whitespace-nowrap rounded-[6px] px-3 py-1.5 text-[13.5px] transition-colors duration-150',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47796D]/30',
                  isActive
                    ? 'bg-[#E8F0EC] text-[#47796D] font-medium'
                    : 'text-[#737373] hover:bg-[#F7F7F4] hover:text-[#252525]',
                ].join(' ')
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Right: Notification bell, Settings, Profile dropdown, Mobile menu toggle */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={onNotificationClick}
            aria-label="Notifications"
            title="Notifications"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[#737373] hover:bg-[#F7F7F4] hover:text-[#252525] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47796D]/30 transition-colors cursor-pointer"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              onNavigateSettings?.();
            }}
            aria-label="Settings"
            title="Settings"
            aria-current={isSettingsActive ? 'page' : undefined}
            className={[
              'inline-flex h-8 w-8 items-center justify-center rounded-[6px] transition-colors cursor-pointer',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47796D]/30',
              isSettingsActive
                ? 'bg-[#E8F0EC] text-[#47796D]'
                : 'text-[#737373] hover:bg-[#F7F7F4] hover:text-[#252525]',
            ].join(' ')}
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="relative" ref={profileDropdownRef}>
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                setProfileMenuOpen((prev) => !prev);
              }}
              aria-label="Open profile menu"
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              title="Profile"
              className={[
                'inline-flex h-8 w-8 items-center justify-center rounded-[6px] transition-colors cursor-pointer',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47796D]/30',
                profileMenuOpen
                  ? 'bg-[#E8F0EC] text-[#47796D]'
                  : 'text-[#737373] hover:bg-[#F7F7F4] hover:text-[#252525]',
              ].join(' ')}
            >
              <CircleUser className="h-4 w-4" aria-hidden="true" />
            </button>

            {profileMenuOpen && (
              <div
                role="menu"
                aria-label="User menu"
                className="absolute right-0 mt-2 w-60 rounded-[8px] border border-[#E7E7E2] bg-white shadow-[var(--shadow-modal)] z-40"
              >
                <div className="flex items-center gap-2.5 border-b border-[#E7E7E2] px-3.5 py-3">
                  <div
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-[#E8F0EC] text-xs font-semibold text-[#47796D]"
                  >
                    {profile?.initials || 'ST'}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-[#252525] leading-tight">
                      {profile?.name || 'Student'}
                    </p>
                    <p className="truncate text-xs text-[#737373] leading-tight mt-0.5">
                      {profile?.role || ''}
                    </p>
                  </div>
                </div>

                <div className="p-1.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onNavigateProfile?.();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-[13px] text-[#252525] hover:bg-[#F7F7F4] focus-visible:bg-[#F7F7F4] focus-visible:outline-none transition-colors cursor-pointer"
                  >
                    <User className="h-4 w-4 text-[#737373]" aria-hidden="true" />
                    <span>My Profile</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onLogout?.();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-[13px] text-[#B42318] hover:bg-[#FEF3F2] focus-visible:bg-[#FEF3F2] focus-visible:outline-none transition-colors cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setProfileMenuOpen(false);
              setMobileNavOpen((prev) => !prev);
            }}
            aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileNavOpen}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#E7E7E2] bg-white text-[#252525] hover:bg-[#F7F7F4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47796D]/30 md:hidden cursor-pointer ml-0.5"
          >
            {mobileNavOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile navigation menu */}
      {mobileNavOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-[#E7E7E2] bg-white px-4 py-2.5 md:hidden"
        >
          <ul className="space-y-1">
            {PRIMARY_NAV_ITEMS.map(({ label, to, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) =>
                    [
                      'flex items-center gap-2.5 rounded-[6px] px-3 py-2 text-[13.5px] transition-colors duration-150',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47796D]/30',
                      isActive
                        ? 'bg-[#E8F0EC] text-[#47796D] font-medium'
                        : 'text-[#737373] hover:bg-[#F7F7F4] hover:text-[#252525]',
                    ].join(' ')
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
