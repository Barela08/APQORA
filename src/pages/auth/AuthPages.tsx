import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2, Loader2, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { ApqoraLogo } from '../../components/ApqoraLogo';
import { useAuth } from '../../components/AuthContext';
import { apiUrl } from '../../lib/apiBase';

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3.01h3.88c2.27-2.09 3.58-5.17 3.58-8.84Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.88-3.01c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.1-6.7-4.93H1.3v3.1A12 12 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.3 14.31a7.2 7.2 0 0 1 0-4.62V6.59H1.3a12 12 0 0 0 0 10.82l4-3.1Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.77c1.76 0 3.34.6 4.58 1.8l3.44-3.44C17.94 1.19 15.23 0 12 0A12 12 0 0 0 1.3 6.59l4 3.1c.94-2.83 3.58-4.92 6.7-4.92Z"
    />
  </svg>
);

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your full name').max(100),
    email: z.string().trim().email('Enter a valid email address').max(150),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

const resetRequestSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
});

const resetConfirmSchema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/dashboard';
  return raw;
}

export const LoginPage: React.FC = () => {
  const { signInWithGoogle, loginWithEmail, settings } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const nextPath = safeNextPath(params.get('next'));
  const [authError, setAuthError] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });

  const handleGoogle = async () => {
    setAuthError('');
    setGoogleLoading(true);
    try {
      const profile = await signInWithGoogle();
      if (profile) {
        navigate(profile.emailVerified ? nextPath : '/verify-email', { replace: true });
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const onSubmit = async (values: z.infer<typeof loginSchema>) => {
    setAuthError('');
    try {
      const profile = await loginWithEmail(values.email, values.password);
      if (!profile.emailVerified) {
        navigate(`/verify-email?next=${encodeURIComponent(nextPath)}`, { replace: true });
      } else {
        navigate(nextPath, { replace: true });
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7 sm:p-8 space-y-6">
          <div className="space-y-2 text-center">
            <div className="flex justify-center">
              <ApqoraLogo variant="horizontal" size="md" />
            </div>
            <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white pt-2">
              Sign in to your workspace
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Product of {settings.companyName}
            </p>
          </div>

          {authError && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
              {authError}
            </div>
          )}

          {settings.googleOAuthEnabled && (
            <button
              type="button"
              disabled={googleLoading || isSubmitting}
              onClick={handleGoogle}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-60"
            >
              {googleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleMark />}
              <span>Continue with Google</span>
            </button>
          )}

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            <span>or email</span>
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <input
                {...register('email')}
                type="email"
                autoComplete="email"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                placeholder="you@domain.com"
              />
              {errors.email && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.email.message}</p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <input
                {...register('password')}
                type="password"
                autoComplete="current-password"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                placeholder="••••••••"
              />
              {errors.password && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                  {errors.password.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting || googleLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Sign In</span>
            </button>
          </form>

          <p className="text-center text-xs text-slate-600 dark:text-slate-400">
            New to APQORA?{' '}
            <Link to="/register" className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </PublicLayout>
  );
};

export const RegisterPage: React.FC = () => {
  const { signInWithGoogle, registerWithEmail, settings } = useAuth();
  const navigate = useNavigate();
  const [authError, setAuthError] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
  });

  const handleGoogle = async () => {
    setAuthError('');
    setGoogleLoading(true);
    try {
      const profile = await signInWithGoogle();
      if (profile) {
        navigate(profile.emailVerified ? '/dashboard' : '/verify-email', { replace: true });
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const onSubmit = async (values: z.infer<typeof registerSchema>) => {
    setAuthError('');
    try {
      const result = await registerWithEmail(values.fullName, values.email, values.password);
      if (result.profile.emailVerified) {
        navigate('/dashboard', { replace: true });
      } else {
        navigate('/verify-email', {
          replace: true,
          state: {
            emailJustSent: result.verificationSent,
            verificationProvider: result.verificationProvider,
            verificationError: result.verificationError,
          },
        });
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Registration failed.');
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7 sm:p-8 space-y-6">
          <div className="space-y-2 text-center">
            <div className="flex justify-center">
              <ApqoraLogo variant="horizontal" size="md" />
            </div>
            <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white pt-2">
              Create your APQORA account
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Full access to all Android WebView tools · {settings.companyName}
            </p>
          </div>

          {!settings.allowNewRegistrations && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
              New email registrations are currently paused by the administrator.
            </div>
          )}

          {authError && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
              {authError}
            </div>
          )}

          {settings.googleOAuthEnabled && (
            <button
              type="button"
              disabled={googleLoading || isSubmitting}
              onClick={handleGoogle}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-60"
            >
              {googleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleMark />}
              <span>Sign up with Google</span>
            </button>
          )}

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            <span>or create with email</span>
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name
              </label>
              <input
                {...register('fullName')}
                autoComplete="name"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                placeholder="Jordan Patel"
              />
              {errors.fullName && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.fullName.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <input
                {...register('email')}
                type="email"
                autoComplete="email"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                placeholder="you@domain.com"
              />
              {errors.email && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <input
                {...register('password')}
                type="password"
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                placeholder="At least 8 characters"
              />
              {errors.password && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                  {errors.password.message}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Confirm Password
              </label>
              <input
                {...register('confirmPassword')}
                type="password"
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                placeholder="Repeat password"
              />
              {errors.confirmPassword && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                  {errors.confirmPassword.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting || googleLoading || !settings.allowNewRegistrations}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Create Account</span>
            </button>
          </form>

          <p className="text-center text-xs text-slate-600 dark:text-slate-400">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </PublicLayout>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const { requestPasswordReset, completePasswordReset } = useAuth();
  const [params] = useSearchParams();
  const oobCode = params.get('oobCode');
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const reqForm = useForm<z.infer<typeof resetRequestSchema>>({
    resolver: zodResolver(resetRequestSchema),
  });

  const confirmForm = useForm<z.infer<typeof resetConfirmSchema>>({
    resolver: zodResolver(resetConfirmSchema),
  });

  const onRequest = async (values: z.infer<typeof resetRequestSchema>) => {
    setErrorMsg('');
    try {
      await requestPasswordReset(values.email);
      setDone(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  };

  const onConfirm = async (values: z.infer<typeof resetConfirmSchema>) => {
    if (!oobCode) return;
    setErrorMsg('');
    try {
      await completePasswordReset(oobCode, values.password);
      setDone(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reset link expired or invalid.');
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7 sm:p-8 space-y-6">
          <div className="space-y-2 text-center">
            <div className="flex justify-center">
              <ApqoraLogo variant="symbol" size="lg" />
            </div>
            <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white pt-1">
              {oobCode ? 'Set a new password' : 'Reset your password'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {oobCode
                ? 'Choose a new secure password for your APQORA account.'
                : 'Enter your email address and Firebase will send a reset link.'}
            </p>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {done ? (
            <div className="space-y-4 text-center">
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-4 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {oobCode
                    ? 'Your password has been updated. You can now sign in.'
                    : 'Password reset link sent. Please check your inbox and spam folder.'}
                </span>
              </div>
              <Link
                to="/login"
                className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
              >
                Return to Sign In
              </Link>
            </div>
          ) : oobCode ? (
            <form onSubmit={confirmForm.handleSubmit(onConfirm)} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  New Password
                </label>
                <input
                  {...confirmForm.register('password')}
                  type="password"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                {confirmForm.formState.errors.password && (
                  <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                    {confirmForm.formState.errors.password.message}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Confirm New Password
                </label>
                <input
                  {...confirmForm.register('confirmPassword')}
                  type="password"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                {confirmForm.formState.errors.confirmPassword && (
                  <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                    {confirmForm.formState.errors.confirmPassword.message}
                  </p>
                )}
              </div>
              <button
                type="submit"
                disabled={confirmForm.formState.isSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {confirmForm.formState.isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Update Password</span>
              </button>
            </form>
          ) : (
            <form onSubmit={reqForm.handleSubmit(onRequest)} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Email Address
                </label>
                <input
                  {...reqForm.register('email')}
                  type="email"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  placeholder="you@domain.com"
                />
                {reqForm.formState.errors.email && (
                  <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                    {reqForm.formState.errors.email.message}
                  </p>
                )}
              </div>
              <button
                type="submit"
                disabled={reqForm.formState.isSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {reqForm.formState.isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Send Reset Link</span>
              </button>
            </form>
          )}

          <p className="text-center text-xs text-slate-600 dark:text-slate-400">
            Remembered your password?{' '}
            <Link to="/login" className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </PublicLayout>
  );
};

export const VerifyEmailPage: React.FC = () => {
  const { user, firebaseUser, authReady, sendVerificationEmail, refreshVerificationStatus, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const nextPath = safeNextPath(params.get('next'));
  const tokenParam = params.get('token');
  const verifiedParam = params.get('verified');
  const verifyErrorParam = params.get('verifyError');
  const navState = (location.state || {}) as {
    emailJustSent?: boolean;
    verificationProvider?: 'smtp' | 'firebase';
    verificationError?: string;
  };

  const [statusMsg, setStatusMsg] = useState(
    navState.emailJustSent
      ? navState.verificationProvider === 'smtp'
        ? 'Verification email sent via SMTP! Open your inbox (and spam folder) and click the verification link.'
        : 'Verification email sent! Open your inbox (and spam folder) and click the verification link.'
      : ''
  );
  const [errorMsg, setErrorMsg] = useState(verifyErrorParam || navState.verificationError || '');
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirmingToken, setConfirmingToken] = useState(Boolean(tokenParam));
  const [cooldown, setCooldown] = useState(navState.emailJustSent ? 45 : 0);

  const isVerified = Boolean(firebaseUser?.emailVerified || user?.emailVerified);

  // Handle direct SMTP verification link (/verify-email?token=...)
  useEffect(() => {
    if (!tokenParam) return;
    let active = true;
    setConfirmingToken(true);
    setErrorMsg('');
    fetch(apiUrl(`/api/auth/verify-email?token=${encodeURIComponent(tokenParam)}&format=json`))
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!active) return;
        if (!res.ok || !data.ok) {
          setErrorMsg(data.error || 'Verification link is invalid or expired.');
          setConfirmingToken(false);
          return;
        }
        setStatusMsg('Email verified successfully! Opening your workspace…');
        if (authReady && user) {
          await refreshVerificationStatus();
          navigate(nextPath, { replace: true });
        } else {
          setConfirmingToken(false);
        }
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg('Unable to verify link right now. Please try again.');
        setConfirmingToken(false);
      });
    return () => {
      active = false;
    };
  }, [tokenParam, authReady, user, refreshVerificationStatus, navigate, nextPath]);

  // Handle redirect-style confirmation (/verify-email?verified=1)
  useEffect(() => {
    if (verifiedParam !== '1' || !authReady || !user) return;
    void refreshVerificationStatus().then((ok) => {
      if (ok) navigate(nextPath, { replace: true });
    });
  }, [verifiedParam, authReady, user, refreshVerificationStatus, navigate, nextPath]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // Automatically detect verification when user returns to this tab or clicks the email link
  useEffect(() => {
    if (!authReady || !user || isVerified || confirmingToken) return;

    const checkSilently = async () => {
      try {
        const ok = await refreshVerificationStatus();
        if (ok) navigate(nextPath, { replace: true });
      } catch {
        // Ignore transient background refresh errors
      }
    };

    const interval = setInterval(checkSilently, 6000);
    const onFocus = () => {
      void checkSilently();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [authReady, user, isVerified, confirmingToken, refreshVerificationStatus, navigate, nextPath]);

  if (!authReady || confirmingToken) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1117]">
        <div className="inline-flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
          <span>{confirmingToken ? 'Confirming verification link…' : 'Checking verification status…'}</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <PublicLayout>
        <div className="max-w-md mx-auto px-4 py-16">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7 sm:p-8 space-y-5 text-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center mx-auto">
              <MailCheck className="w-7 h-7 text-emerald-700 dark:text-emerald-400" />
            </div>
            <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
              {statusMsg ? 'Email Verified' : 'Verify Your Email'}
            </h1>
            {statusMsg && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
                {errorMsg}
              </div>
            )}
            <Link
              to="/login"
              className="inline-flex items-center justify-center w-full px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
            >
              Sign In to Continue
            </Link>
          </div>
        </div>
      </PublicLayout>
    );
  }

  if (isVerified) {
    return <Navigate to={nextPath} replace />;
  }

  const handleResend = async () => {
    if (cooldown > 0) return;
    setSending(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const provider = await sendVerificationEmail();
      setStatusMsg(
        provider === 'smtp'
          ? 'A fresh verification link was sent via SMTP. Please check Inbox and Spam/Junk.'
          : 'A fresh verification link has been sent. Please check Inbox and Spam/Junk.'
      );
      setCooldown(60);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send verification email.');
    } finally {
      setSending(false);
    }
  };

  const handleCheckVerified = async () => {
    setChecking(true);
    setErrorMsg('');
    try {
      const ok = await refreshVerificationStatus();
      if (ok) {
        navigate(nextPath, { replace: true });
      } else {
        setStatusMsg('Not verified yet. Click the link in your email first, then press this button again.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not refresh verification status.');
    } finally {
      setChecking(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-7 sm:p-8 space-y-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center mx-auto">
            <MailCheck className="w-7 h-7 text-emerald-700 dark:text-emerald-400" />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
              Verify your email to continue
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              We require email verification before opening the APQORA dashboard or creating any Android app. A verification link was sent to:
            </p>
            <p className="font-mono text-xs font-semibold text-slate-900 dark:text-white bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 break-all">
              {user.email}
            </p>
          </div>

          {statusMsg && (
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
              {statusMsg}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={checking}
              onClick={handleCheckVerified}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {checking ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              <span>I&apos;ve Verified — Open Dashboard</span>
            </button>

            <button
              type="button"
              disabled={sending || cooldown > 0}
              onClick={handleResend}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-sm font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              {sending && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {cooldown > 0
                  ? `Resend Verification Email (${cooldown}s)`
                  : navState.emailJustSent
                  ? 'Resend Verification Email'
                  : 'Send Verification Email'}
              </span>
            </button>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Didn&apos;t see it? Check your <strong>Spam / Junk</strong> or <strong>Promotions</strong> folder.
          </p>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out &amp; use a different email</span>
            </button>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
};
