import { useEffect, useState } from 'react';
import { AlertCircle, Check, Pencil } from 'lucide-react';
import { Badge, Button, Card, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { getInitials } from '../services/localPreferences';

function formatAccountDate(isoDate) {
  if (!isoDate) return '—';
  return new Date(isoDate).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Authenticated Student Profile page backed by AuthContext and PATCH /api/users/me.
 */
export function ProfilePage() {
  const { user, updateProfile } = useAuth();

  const [fullNameInput, setFullNameInput] = useState(user?.full_name || '');
  const [isEditing, setIsEditing] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [apiError, setApiError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!isEditing) {
      setFullNameInput(user?.full_name || '');
    }
  }, [user?.full_name, isEditing]);

  const displayedName = isEditing
    ? fullNameInput.trim() || user?.full_name || 'Student'
    : user?.full_name || 'Student';
  const initials = getInitials(displayedName);

  const handleStartEdit = () => {
    setFullNameInput(user?.full_name || '');
    setFieldError('');
    setApiError('');
    setSavedNotice(false);
    setIsEditing(true);
  };

  const handleCancel = () => {
    setFullNameInput(user?.full_name || '');
    setFieldError('');
    setApiError('');
    setIsEditing(false);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setApiError('');

    const cleaned = fullNameInput.trim().replace(/\s+/g, ' ');
    if (cleaned.length < 2 || cleaned.length > 120) {
      setFieldError('Full name must be between 2 and 120 characters.');
      return;
    }

    setFieldError('');
    setIsSaving(true);

    try {
      await updateProfile({ full_name: cleaned });
      setIsEditing(false);
      setSavedNotice(true);
    } catch (err) {
      setApiError(err?.message || 'Unable to update your profile. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold text-[#252525] tracking-[-0.02em]">
            My Profile
          </h2>
          <p className="text-sm text-[#737373]">
            Manage your VocalMerit account details.
          </p>
        </div>

        {!isEditing && (
          <Button
            variant="secondary"
            size="md"
            icon={Pencil}
            onClick={handleStartEdit}
            className="w-full sm:w-auto shrink-0"
          >
            Edit Profile
          </Button>
        )}
      </div>

      {savedNotice && !isEditing && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[8px] border border-[#D3E3DC] bg-[#E8F0EC] px-4 py-2.5 text-sm text-[#47796D]"
        >
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Profile updated and saved to your account.</span>
        </div>
      )}

      {/* Identity Summary Header */}
      <Card padding="lg">
        <div className="flex items-center gap-4">
          <div
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[10px] bg-[#E8F0EC] text-lg font-semibold text-[#47796D]"
          >
            {initials}
          </div>
          <div className="min-w-0 space-y-0.5">
            <h3 className="truncate text-base font-semibold text-[#252525]">
              {displayedName}
            </h3>
            <p className="truncate text-sm text-[#737373]">
              {user?.email || ''}
            </p>
            {user?.created_at && (
              <p className="text-xs text-[#737373]">
                Member since {formatAccountDate(user.created_at)}
              </p>
            )}
          </div>
        </div>
      </Card>

      {/* Profile Details / Edit Form */}
      {isEditing ? (
        <form onSubmit={handleSave} noValidate>
          <Card padding="lg" className="space-y-5">
            {apiError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[8px] border border-[#FECDCA] bg-[#FEF3F2] px-3.5 py-3 text-xs text-[#B42318]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{apiError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Full name"
                value={fullNameInput}
                onChange={(e) => {
                  setFullNameInput(e.target.value);
                  if (fieldError) setFieldError('');
                  if (apiError) setApiError('');
                }}
                error={fieldError}
                placeholder="Enter your full name"
                disabled={isSaving}
              />

              <Input
                label="Email address"
                type="email"
                value={user?.email || ''}
                disabled
                hint="Email address is linked to your account and cannot be changed."
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E7E7E2] pt-4">
              <Button
                variant="secondary"
                size="md"
                onClick={handleCancel}
                disabled={isSaving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={isSaving}
              >
                {isSaving ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </Card>
        </form>
      ) : (
        <Card padding="none">
          <dl className="divide-y divide-[#E7E7E2]">
            <div className="grid grid-cols-1 gap-1 px-6 py-4 sm:grid-cols-3 sm:gap-4">
              <dt className="text-[13px] text-[#737373]">Full name</dt>
              <dd className="text-sm font-medium text-[#252525] sm:col-span-2">
                {user?.full_name || '—'}
              </dd>
            </div>
            <div className="grid grid-cols-1 gap-1 px-6 py-4 sm:grid-cols-3 sm:gap-4">
              <dt className="text-[13px] text-[#737373]">Email address</dt>
              <dd className="text-sm font-medium text-[#252525] sm:col-span-2">
                {user?.email || '—'}
              </dd>
            </div>
            <div className="grid grid-cols-1 gap-1 px-6 py-4 sm:grid-cols-3 sm:gap-4">
              <dt className="text-[13px] text-[#737373]">Account status</dt>
              <dd className="sm:col-span-2">
                <Badge variant={user?.is_active ? 'accent' : 'neutral'}>
                  {user?.is_active ? 'Active' : 'Inactive'}
                </Badge>
              </dd>
            </div>
            <div className="grid grid-cols-1 gap-1 px-6 py-4 sm:grid-cols-3 sm:gap-4">
              <dt className="text-[13px] text-[#737373]">Account created</dt>
              <dd className="text-sm font-medium text-[#252525] sm:col-span-2">
                {formatAccountDate(user?.created_at)}
              </dd>
            </div>
          </dl>
        </Card>
      )}
    </div>
  );
}
