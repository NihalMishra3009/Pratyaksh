import { AUTH_ROLES, type RoleKey } from './authRoles';

export type PratyakshRole = RoleKey | 'guest';

export interface PratyakshSession {
  role: PratyakshRole;
  roleTitle: string;
  zone: string;
  operatorId: string;
  email: string;
  loggedInAt: string;
  mode?: 'operator' | 'guest';
  signedInAt?: string;
}

const SESSION_KEY = 'pratyaksh_session';

export const ROLE_EMAIL_MAP: Record<RoleKey, string> = Object.fromEntries(
  AUTH_ROLES.map((r) => [r.key, r.email])
) as Record<RoleKey, string>;

export function createGuestSession(): PratyakshSession {
  const now = new Date().toISOString();
  return {
    role: 'guest',
    roleTitle: 'Judge / Guest',
    zone: 'Full Port Command',
    operatorId: 'GUEST',
    email: 'judge.guest@jnpa.gov.in',
    loggedInAt: now,
    mode: 'guest',
    signedInAt: now,
  };
}

export function getStoredSession(): PratyakshSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PratyakshSession>;
    if (!parsed.role || !parsed.roleTitle || !parsed.email || !parsed.operatorId) {
      return null;
    }
    return parsed as PratyakshSession;
  } catch {
    return null;
  }
}

export function saveSession(session: PratyakshSession): PratyakshSession {
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
  return session;
}

export function ensureGuestSession(): PratyakshSession {
  const existing = getStoredSession();
  if (existing) return existing;
  return saveSession(createGuestSession());
}

export function clearSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}
