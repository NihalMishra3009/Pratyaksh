export type PratyakshRole = 'Ops Manager' | 'Marine & AIS' | 'Yard & Rail';

export interface PratyakshSession {
  email: string;
  role: PratyakshRole | 'Judge / Guest';
  mode: 'operator' | 'guest';
  signedInAt: string;
}

const SESSION_KEY = 'pratyaksh_session';

export const ROLE_EMAIL_MAP: Record<PratyakshRole, string> = {
  'Ops Manager': 'operator@jnpa.gov.in',
  'Marine & AIS': 'vts.ais@jnpa.gov.in',
  'Yard & Rail': 'yard.rail@jnpa.gov.in',
};

export function getStoredSession(): PratyakshSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PratyakshSession>;
    if (!parsed.email || !parsed.role || !parsed.mode) return null;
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
  return saveSession({
    email: 'judge.guest@jnpa.gov.in',
    role: 'Judge / Guest',
    mode: 'guest',
    signedInAt: new Date().toISOString(),
  });
}

export function clearSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}
