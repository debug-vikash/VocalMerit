import { useState } from 'react';
import { AlertCircle, Lock, Mail, Mic, User } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validate = () => {
    const errors = {};
    const trimmedName = fullName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 120) {
      errors.fullName = 'Full name must be between 2 and 120 characters.';
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      errors.email = 'Enter a valid email address.';
    }
    if (!password || !password.trim() || password.length < 8 || password.length > 128) {
      errors.password = 'Password must be between 8 and 128 characters.';
    } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      errors.password = 'Password must include at least one letter and one number.';
    }
    if (confirmPassword !== password) {
      errors.confirmPassword = 'Passwords do not match.';
    }
    return errors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setApiError('');

    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      await register({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
      });
      navigate('/', { replace: true });
    } catch (err) {
      setApiError(err?.message || 'Unable to create account. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F7F4] px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-[#47796D] text-white">
            <Mic className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-[#252525] tracking-[-0.02em]">
              Create your VocalMerit account
            </h1>
            <p className="text-sm text-[#737373]">
              Practice technical interviews with voice recording and AI feedback
            </p>
          </div>
        </div>

        <Card padding="lg">
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {apiError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[8px] border border-[#FECDCA] bg-[#FEF3F2] px-3.5 py-3 text-xs text-[#B42318]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{apiError}</span>
              </div>
            )}

            <Input
              label="Full name"
              type="text"
              icon={User}
              autoComplete="name"
              placeholder="Enter your full name"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (fieldErrors.fullName) setFieldErrors((p) => ({ ...p, fullName: '' }));
                if (apiError) setApiError('');
              }}
              error={fieldErrors.fullName}
            />

            <Input
              label="Email address"
              type="email"
              icon={Mail}
              autoComplete="email"
              placeholder="you@university.edu"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
                if (apiError) setApiError('');
              }}
              error={fieldErrors.email}
            />

            <Input
              label="Password"
              type="password"
              icon={Lock}
              autoComplete="new-password"
              placeholder="At least 8 characters with a letter and number"
              hint="Use 8+ characters including at least one letter and one number."
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }));
                if (apiError) setApiError('');
              }}
              error={fieldErrors.password}
            />

            <Input
              label="Confirm password"
              type="password"
              icon={Lock}
              autoComplete="new-password"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((p) => ({ ...p, confirmPassword: '' }));
                }
                if (apiError) setApiError('');
              }}
              error={fieldErrors.confirmPassword}
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isSubmitting}
              className="w-full mt-2"
            >
              {isSubmitting ? 'Creating account...' : 'Create account'}
            </Button>
          </form>
        </Card>

        <p className="text-center text-sm text-[#737373]">
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-medium text-[#47796D] hover:text-[#3B665C] transition-colors"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
