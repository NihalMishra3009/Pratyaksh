export type RoleKey =
  | 'manager'
  | 'doc_station'
  | 'transport'
  | 'open_yard'
  | 'warehouse';

export interface AuthRoleDefinition {
  key: RoleKey;
  title: string;
  tabLabel: string;
  zone: string;
  id: string;
  email: string;
  password: string;
}

export const AUTH_ROLES: readonly AuthRoleDefinition[] = [
  {
    key: 'manager',
    title: 'Port Operations Manager',
    tabLabel: 'Port Operations Manager',
    zone: 'Full Port Command',
    id: 'MGR-01',
    email: 'ops.manager@jnpa.gov.in',
    password: 'Pratyaksh@Mgr27',
  },
  {
    key: 'doc_station',
    title: 'Dock Officer',
    tabLabel: 'Dock Officer',
    zone: 'Dock Station',
    id: 'DOC-01',
    email: 'dock.officer@jnpa.gov.in',
    password: 'Pratyaksh@Doc27',
  },
  {
    key: 'transport',
    title: 'Transport Officer',
    tabLabel: 'Transport Officer',
    zone: 'Transport & Rail',
    id: 'TRN-01',
    email: 'transport.officer@jnpa.gov.in',
    password: 'Pratyaksh@Trn27',
  },
  {
    key: 'open_yard',
    title: 'Yard Officer',
    tabLabel: 'Yard Officer',
    zone: 'Open Yard',
    id: 'YRD-01',
    email: 'yard.officer@jnpa.gov.in',
    password: 'Pratyaksh@Yrd27',
  },
  {
    key: 'warehouse',
    title: 'Warehouse Officer',
    tabLabel: 'Warehouse Officer',
    zone: 'Warehouse & CFS',
    id: 'WHS-01',
    email: 'warehouse.officer@jnpa.gov.in',
    password: 'Pratyaksh@Whs27',
  },
] as const;

export const AUTH_ROLE_MAP: Record<RoleKey, AuthRoleDefinition> = {
  manager: AUTH_ROLES[0],
  doc_station: AUTH_ROLES[1],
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
    normalizedId === role.email.toLowerCase();
  const passwordMatches = password === role.password;

  if (!idMatches || !passwordMatches) {
    return { ok: false, error: `Invalid ID/email or password for ${role.title}` };
  }

  return { ok: true, role };
}
