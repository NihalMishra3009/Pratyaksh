import React, { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { HelmIcon, PratyakshLogo } from './brand/PratyakshLogo';
import { HarborSilhouette } from './brand/HarborSilhouette';
import {
  AUTH_ROLES,
  authenticateRole,
  getRoleDefinition,
  type RoleKey,
} from '../utils/authRoles';
import type { PratyakshSession } from '../utils/session';

interface SignInPageProps {
  onBackHome: () => void;
  onCompleteSignIn: (session: PratyakshSession) => void;
  onContinueGuest: () => void;
}

export const SignInPage: React.FC<SignInPageProps> = ({
  onBackHome,
  onCompleteSignIn,
  onContinueGuest,
}) => {
  const [selectedRoleKey, setSelectedRoleKey] = useState<RoleKey>('manager');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [accessModalOpen, setAccessModalOpen] = useState(false);

  useEffect(() => {
    if (!accessModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccessModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accessModalOpen]);

  const activeRole = getRoleDefinition(selectedRoleKey);
  const rolePlaceholder = `${activeRole.id} / ${activeRole.officialId} or ${activeRole.email}`;

  const handleSelectRole = (key: RoleKey) => {
    setSelectedRoleKey(key);
    if (authError) setAuthError('');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const result = authenticateRole(selectedRoleKey, identifier, password);
    if (!result.ok) {
      setAuthError(result.error);
      return;
    }

    const now = new Date().toISOString();
    setAuthError('');
    onCompleteSignIn({
      role: result.role.key,
      roleTitle: result.role.title,
      badge: result.role.badge,
      officerName: result.role.officerName,
      officialId: result.role.officialId,
      operatorId: result.role.id,
      email: result.role.email,
      zone: result.role.zone,
      isGuest: false,
      loggedInAt: now,
      mode: 'operator',
      signedInAt: now,
    });
  };

  return (
    <div
      className="relative min-h-screen bg-[#F8F5EE] text-[#0E1117] flex flex-col justify-between overflow-x-hidden"
      style={{ fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif" }}
    >
      {/* Faint bottom-left HarborSilhouette behind content */}
      <HarborSilhouette className="fixed bottom-0 left-0 w-[400px] sm:w-[500px] h-auto z-0" />

      {/* Borderless Top Header */}
      <header className="relative z-10 h-[72px] w-full max-w-[1440px] mx-auto px-6 lg:px-14 flex items-center justify-between">
        <PratyakshLogo onClick={onBackHome} />
        <button
          type="button"
          onClick={onBackHome}
          className="cursor-pointer text-sm font-medium text-[#4F555E] hover:text-[#11151C] transition-colors rounded px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C]"
        >
          &larr; Back to Home
        </button>
      </header>

      {/* Main Centered Content */}
      <main className="relative z-10 px-4 py-6 flex flex-col items-center">
        {/* Centered Intro Above Card */}
        <div className="text-center max-w-lg">
          <span className="inline-block rounded-full bg-[#F25A1C] px-4 py-1 text-[10px] font-bold uppercase tracking-[0.09em] text-white">
            PORT OPERATIONS COMMAND
          </span>
          <h1 className="mt-3.5 text-[clamp(1.85rem,3vw,2.45rem)] font-bold tracking-[-0.025em] text-[#0E1117]">
            Port Operator Sign In
          </h1>
          <p className="mt-1.5 text-[14px] text-[#5C626B]">
            Sign in to access live AIS telemetry, berth orchestration, and AI port command.
          </p>
        </div>

        {/* Centered White Card */}
        <div className="w-full max-w-[410px] mx-auto mt-7 bg-white rounded-[14px] border border-[#E7E2D8] shadow-[0_14px_40px_-14px_rgba(24,20,14,0.12)] overflow-hidden">
          <div className="px-7 pt-7 pb-6">
            <div className="flex justify-center">
              <HelmIcon className="w-11 h-11" />
            </div>

            <h2 className="mt-3 text-center text-[20px] font-bold text-[#0E1117]">
              Sign in to PRATYAKSH
            </h2>
            <p className="mt-0.5 text-center text-[12px] text-[#6A7078]">
              Authorized JNPA &middot; INNSA personnel only
            </p>

            {/* 5-Role Balanced Selector Grid */}
            <div
              role="group"
              aria-label="Select operator role"
              className="mt-5 grid grid-cols-2 gap-2"
            >
              {AUTH_ROLES.map((role, idx) => {
                const active = selectedRoleKey === role.key;
                return (
                  <button
                    key={role.key}
                    type="button"
                    onClick={() => handleSelectRole(role.key)}
                    className={`cursor-pointer rounded-[9px] border px-2.5 py-2 flex items-center justify-center gap-1.5 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C] ${
                      idx === 0 ? 'col-span-2' : ''
                    } ${
                      active
                        ? 'border-[#F25A1C] bg-[#FCF6F0] font-bold text-[#11151C]'
                        : 'border-[#E3DED4] bg-white font-medium text-[#5C626B] hover:bg-[#FAF8F4]'
                    }`}
                  >
                    {active && <span className="h-1.5 w-1.5 rounded-full bg-[#F25A1C] shrink-0" />}
                    <span className="truncate">{role.title}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-center text-[11.5px] font-medium text-[#6A7078]">
              Manages: <span className="font-semibold text-[#11151C]">{activeRole.zone}</span>
            </p>

            {/* Operator ID / Work Email & Password Form */}
            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="operator-identifier"
                  className="block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#4C5460] mb-1.5"
                >
                  OPERATOR ID OR WORK EMAIL
                </label>
                <input
                  id="operator-identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (authError) setAuthError('');
                  }}
                  placeholder={rolePlaceholder}
                  className="w-full h-11 rounded-[9px] border border-[#DDD8CE] bg-white px-3.5 text-[13px] text-[#0E1117] placeholder-[#8C9199] focus:outline-none focus:border-[#F25A1C] focus:ring-2 focus:ring-[#F25A1C]/15 transition"
                />
              </div>

              <div>
                <label
                  htmlFor="operator-password"
                  className="block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#4C5460] mb-1.5"
                >
                  PASSWORD
                </label>
                <div className="relative">
                  <input
                    id="operator-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (authError) setAuthError('');
                    }}
                    placeholder="Enter role password"
                    className="w-full h-11 rounded-[9px] border border-[#DDD8CE] bg-white pl-3.5 pr-10 text-[13px] text-[#0E1117] placeholder-[#8C9199] focus:outline-none focus:border-[#F25A1C] focus:ring-2 focus:ring-[#F25A1C]/15 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="cursor-pointer absolute inset-y-0 right-0 flex items-center px-3 text-[#6A7078] hover:text-[#0E1117] focus-visible:outline-none focus-visible:text-[#F25A1C]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {authError && (
                <p role="alert" className="text-[11.5px] font-medium text-[#DC4E14]">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                className="cursor-pointer w-full h-11 rounded-[9px] bg-[#0D1014] hover:bg-[#1E232B] text-white text-[12px] font-bold tracking-[0.08em] uppercase transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C]"
              >
                SIGN IN &#9656;
              </button>
            </form>

            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={onContinueGuest}
                className="cursor-pointer text-[12.5px] font-semibold text-[#F25A1C] hover:text-[#DC4E14] transition-colors rounded px-2 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C]"
              >
                Continue as Judge / Guest &rarr;
              </button>
            </div>
          </div>

          {/* Tinted Footer Band 1 */}
          <div className="bg-[#F4F0E8] border-t border-[#E8E3D9] px-6 py-3.5 text-center text-[12px] text-[#5E636B]">
            Need console access?{' '}
            <button
              type="button"
              onClick={() => setAccessModalOpen(true)}
              className="cursor-pointer font-bold underline text-[#0E1117] hover:text-[#F25A1C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C] rounded"
            >
              Request Access
            </button>
          </div>

          {/* Tinted Footer Band 2 */}
          <div className="bg-[#F4F0E8] border-t border-[#E6E1D7] px-6 py-3 flex items-center justify-center gap-1.5 text-[11px] text-[#6E737B]">
            <svg viewBox="0 0 16 16" className="h-3 w-3 fill-current" aria-hidden="true">
              <path d="M11.5 7V5a3.5 3.5 0 1 0-7 0v2H3.5A1.5 1.5 0 0 0 2 8.5v5A1.5 1.5 0 0 0 3.5 15h9a1.5 1.5 0 0 0 1.5-1.5v-5A1.5 1.5 0 0 0 12.5 7h-1ZM6 5a2 2 0 1 1 4 0v2H6V5Z" />
            </svg>
            <span>Protected Session &middot; Hybrid AIS Gateway</span>
          </div>
        </div>
      </main>

      {/* Bottom Page Footer */}
      <footer className="relative z-10 py-5 px-4 text-center text-[11px] text-[#83878E]">
        PRATYAKSH &middot; JNPA &middot; INNSA Digital Twin Platform &middot; Provisioned
        Operations Access
      </footer>

      {/* Request Access Modal */}
      {accessModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="request-access-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#070D17]/60 backdrop-blur-sm p-4"
          onClick={() => setAccessModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-[14px] border border-[#E7E2D8] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-full bg-[#F4F0E8] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F25A1C]">
                  PROVISIONED ACCESS
                </span>
                <h3 id="request-access-title" className="mt-2 text-lg font-bold text-[#0E1117]">
                  JNPA Console Provisioning
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAccessModalOpen(false)}
                aria-label="Close modal"
                className="cursor-pointer rounded-md p-1 text-[#6A7078] hover:bg-[#F4F0E8] hover:text-[#0E1117] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-[#5C626B]">
              Operator accounts for PRATYAKSH are provisioned directly by JNPA IT &amp; Marine
              Operations. Public self-signup is disabled for terminal security.
            </p>
            <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#E7E2D8] pt-4">
              <button
                type="button"
                onClick={() => setAccessModalOpen(false)}
                className="cursor-pointer rounded-[9px] border border-[#DDD8CE] bg-white px-4 py-2 text-xs font-semibold text-[#0E1117] hover:bg-[#FAF8F4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccessModalOpen(false);
                  onContinueGuest();
                }}
                className="cursor-pointer rounded-[9px] bg-[#F25A1C] hover:bg-[#DC4E14] px-4 py-2 text-xs font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C]"
              >
                Continue as Judge / Guest &rarr;
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
