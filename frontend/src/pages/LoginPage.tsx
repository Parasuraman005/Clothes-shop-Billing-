import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, User } from 'lucide-react';
import { apiService } from '../lib/api.ts';
import type { AuthUser } from '../types.ts';

interface LoginPageProps {
  needsAdminSetup: boolean;
  shopName: string;
  logoDataUrl?: string;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

const APP_NAME = 'ThreadLine Retail';
const APP_VERSION = 'Version 1.0.0';
const LOGIN_BG_URL = '/src/assets/images/clothing_store_interior_1797150095212.jpg';

export function LoginPage({ needsAdminSetup, shopName, logoDataUrl, onAuthenticated }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run setup fields
  const [fullName, setFullName] = useState('Store Administrator');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [seedSampleCatalog, setSeedSampleCatalog] = useState(true);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!username.trim()) {
      setError('Please enter your username.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiService.auth.login({
        username: username.trim(),
        password,
      });
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetupSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (username.trim().length < 3) {
      setError('Admin username must be at least 3 characters.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiService.auth.setupAdmin({
        fullName: fullName.trim(),
        username: username.trim(),
        password,
        seedSampleCatalog,
      });
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize admin account.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative min-h-screen flex flex-col justify-between bg-[#173B57] overflow-hidden">
      {/* Clothing store backdrop image */}
      {!bgFailed ? (
        <img
          src={LOGIN_BG_URL}
          alt="Tailored garments inside a modern clothing boutique"
          referrerPolicy="no-referrer"
          onError={() => setBgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#173B57] via-[#1E4A6D] to-[#102A3E]" />
      )}
      <div className="absolute inset-0 bg-[#102A3E]/65 backdrop-blur-[2px]" />

      {/* Centered Split Login Container */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-4xl rounded-xl overflow-hidden shadow-2xl border border-white/20 grid grid-cols-1 md:grid-cols-2 bg-white">
          {/* Left Section – Application Information (Navy Blue #173B57) */}
          <div className="bg-[#173B57] text-white p-8 sm:p-10 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3.5">
                {/* Custom Woven Monogram Logo or Uploaded Shop Logo */}
                <div className="h-12 w-12 rounded-xl bg-[#EAF3FA]/15 border border-[#EAF3FA]/30 flex items-center justify-center shrink-0 overflow-hidden">
                  {logoDataUrl ? (
                    <img
                      src={logoDataUrl}
                      alt={`${shopName} logo`}
                      className="h-full w-full object-contain bg-white p-1"
                    />
                  ) : (
                    <svg
                      viewBox="0 0 36 36"
                      className="h-7 w-7 text-[#EAF3FA]"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M9 10h18" />
                      <path d="M18 10v17" />
                      <path d="M12 16l6-6 6 6" />
                      <rect x="6" y="6" width="24" height="24" rx="5" strokeOpacity="0.45" />
                    </svg>
                  )}
                </div>
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-white">{APP_NAME}</h1>
                  <p className="text-xs text-[#EAF3FA]/80">{shopName}</p>
                </div>
              </div>

              <div className="mt-8 space-y-4">
                <h2 className="text-2xl font-bold leading-snug text-white text-balance">
                  Precision billing and garment stock control.
                </h2>
                <p className="text-sm font-normal text-[#EAF3FA]/85 leading-relaxed">
                  A unified retail workspace for fast barcode POS billing, real-time clothing inventory tracking, supplier invoice settlements, thermal receipt printing, and staff accountability.
                </p>
              </div>
            </div>

            <div className="mt-10 pt-6 border-t border-white/15 flex items-center justify-between text-xs text-[#EAF3FA]/75">
              <span>{APP_VERSION}</span>
              <span>Retail POS Suite</span>
            </div>
          </div>

          {/* Right Section – Login / First-Run Admin Claim Form */}
          <div className="bg-white p-8 sm:p-10 flex flex-col justify-center">
            {needsAdminSetup ? (
              <form onSubmit={handleSetupSubmit} className="space-y-4" noValidate>
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#2878B5]">
                    <ShieldCheck className="h-4 w-4" />
                    <span>Initial Store Setup</span>
                  </div>
                  <h2 className="text-xl font-bold text-[#173B57]">Create Administrator Account</h2>
                  <p className="text-xs text-[#5A6B7F]">
                    Set up your primary administrator login to unlock the billing and inventory suite.
                  </p>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                  >
                    {error}
                  </div>
                )}

                <div>
                  <label htmlFor="setup-fullname" className="block text-xs font-semibold text-[#263445] mb-1">
                    Full Name
                  </label>
                  <input
                    id="setup-fullname"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3.5 py-2.5 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                    placeholder="Enter administrator name"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="setup-username" className="block text-xs font-semibold text-[#263445] mb-1">
                    Admin Username
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5A6B7F]" />
                    <input
                      id="setup-username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white pl-10 pr-3.5 py-2.5 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                      placeholder="e.g. admin"
                      autoComplete="username"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="setup-password" className="block text-xs font-semibold text-[#263445] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5A6B7F]" />
                    <input
                      id="setup-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white pl-10 pr-10 py-2.5 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                      placeholder="Minimum 6 characters"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#5A6B7F] hover:text-[#173B57]"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="setup-confirm" className="block text-xs font-semibold text-[#263445] mb-1">
                    Confirm Password
                  </label>
                  <input
                    id="setup-confirm"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3.5 py-2.5 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    required
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs text-[#5A6B7F] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={seedSampleCatalog}
                    onChange={(e) => setSeedSampleCatalog(e.target.checked)}
                    className="h-4 w-4 rounded border-[#DCE3EC] text-[#2878B5] focus:ring-[#2878B5]"
                  />
                  <span>Pre-load starter clothing catalog (12 garments with barcodes)</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-[#2878B5] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1f6397] transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Creating Account...' : 'Create Admin Account & Enter'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-5" noValidate>
                <div>
                  <h2 className="text-2xl font-bold text-[#173B57]">Staff Login</h2>
                  <p className="mt-1 text-xs text-[#5A6B7F]">
                    Sign in with your assigned username and password.
                  </p>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                  >
                    {error}
                  </div>
                )}

                <div className="space-y-4">
                  <div>
                    <label htmlFor="login-username" className="block text-xs font-semibold text-[#263445] mb-1.5">
                      Username
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5A6B7F]" />
                      <input
                        id="login-username"
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full rounded-lg border border-[#DCE3EC] bg-white pl-10 pr-3.5 py-2.5 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                        placeholder="Enter username"
                        autoComplete="username"
                        autoFocus
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="login-password" className="block text-xs font-semibold text-[#263445] mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5A6B7F]" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-lg border border-[#DCE3EC] bg-white pl-10 pr-10 py-2.5 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                        placeholder="Enter password"
                        autoComplete="current-password"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#5A6B7F] hover:text-[#173B57]"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-[#2878B5] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1f6397] transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Signing In...' : 'Login'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Login Footer */}
      <footer className="relative z-10 border-t border-white/15 bg-[#173B57]/90 backdrop-blur-sm px-6 py-3">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#EAF3FA]">
          <div>
            {APP_NAME} · {APP_VERSION}
          </div>
          <div>Developed and Designed by Parasuraman</div>
        </div>
      </footer>
    </div>
  );
}
