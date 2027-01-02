// Client-side demo credentials for hackathon / local demo only.
// Move credential verification to a secure backend auth service before production deployment.

export type RoleKey =
  | 'manager'
  | 'dock_station'
  | 'transport'
  | 'open_yard'
  | 'warehouse';

export interface AuthRoleDefinition {
  key: RoleKey;
  title: string;
  shortLabel: string;
  badge: string;
  officerName: string;
  officialId: string;
  id: string;
  email: string;
  password: string;
  zone: string;
  shiftLine: string;
}

export const AUTH_ROLES: readonly AuthRoleDefinition[] = [
  {
    key: 'manager',
    title: 'Port General Manager',
    shortLabel: 'Port GM',
    badge: 'PORT GENERAL MANAGER',
    officerName: 'Director-General Rajiv Sen (Port GM)',
    officialId: 'JNPA-GM-01',
    id: 'MGR-01',
    email: 'ops.manager@jnpa.gov.in',
    password: 'Pratyaksh@Mgr27',
    zone: 'Full Port Command',
    shiftLine: 'All-Ops Executive Access',
  },
  {
    key: 'dock_station',
    title: 'Dock Station Officer',
    shortLabel: 'Dock Officer',
    badge: 'DOCK STATION OFFICER',
    officerName: 'Officer S. K. Mehta (Dock Master)',
    officialId: 'JNPA-DS-OFFICER-04',
    id: 'DOC-01',
    email: 'dock.officer@jnpa.gov.in',
    password: 'Pratyaksh@Doc27',
    zone: 'Dock Station',
    shiftLine: 'Active Shift: Alpha',
  },
  {
    key: 'transport',
    title: 'Transport & Gate Officer',
    shortLabel: 'Transport Officer',
    badge: 'TRANSPORT & GATE OFFICER',
    officerName: 'Officer R. Deshmukh (Logistics)',
    officialId: 'JNPA-TR-OFFICER-02',
    id: 'TRN-01',
    email: 'transport.officer@jnpa.gov.in',
    password: 'Pratyaksh@Trn27',
    zone: 'Transport & Rail',
    shiftLine: 'Active Shift: Alpha',
  },
  {
    key: 'open_yard',
    title: 'Open Yard Officer',
    shortLabel: 'Yard Officer',
    badge: 'OPEN YARD OFFICER',
    officerName: 'Officer Amit Sharma (Yard Master)',
    officialId: 'JNPA-OY-OFFICER-07',
    id: 'YRD-01',
    email: 'yard.officer@jnpa.gov.in',
    password: 'Pratyaksh@Yrd27',
    zone: 'Open Yard',
    shiftLine: 'Active Shift: Alpha',
  },
  {
    key: 'warehouse',
    title: 'Warehouse & CFS Officer',
    shortLabel: 'Warehouse Officer',
    badge: 'WAREHOUSE & CFS OFFICER',
    officerName: 'Officer V. K. Iyer (CFS / Warehouse In-charge)',
    officialId: 'JNPA-WH-OFFICER-11',
    id: 'WHS-01',
    email: 'warehouse.officer@jnpa.gov.in',
    password: 'Pratyaksh@Whs27',
    zone: 'Warehouse & CFS',
    shiftLine: 'Active Shift: Alpha',
  },
] as const;

export const AUTH_ROLE_MAP: Record<RoleKey, AuthRoleDefinition> = {
  manager: AUTH_ROLES[0],
  dock_station: AUTH_ROLES[1],
  transport: AUTH_ROLES[2],
  open_yard: AUTH_ROLES[3],
  warehouse: AUTH_ROLES[4],
};

export function getRoleDefinition(key: RoleKey): AuthRoleDefinition {
  return AUTH_ROLE_MAP[key];
}

export function authenticateRole(
  roleKey: RoleKey,
  identifier: string,
  password: string
): { ok: true; role: AuthRoleDefinition } | { ok: false; error: string } {
  const role = AUTH_ROLE_MAP[roleKey];
  const normalizedId = identifier.trim().toLowerCase();

  if (!normalizedId || !password) {
    return { ok: false, error: `Invalid ID/email or password for ${role.title}` };
  }

  const idMatches =
    normalizedId === role.id.toLowerCase() ||
    normalizedId === role.officialId.toLowerCase() ||
    normalizedId === role.email.toLowerCase();
  const passwordMatches = password === role.password;

  if (!idMatches || !passwordMatches) {
    return { ok: false, error: `Invalid ID/email or password for ${role.title}` };
  }

  return { ok: true, role };
}
