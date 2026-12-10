export type AdminPermission =
  | 'deposits:read' | 'deposits:review' | 'payments:reconcile' | 'payments:settings'
  | 'support:read' | 'support:reply' | 'reports:read' | 'risk:read' | 'risk:manage' | 'users:read' | 'users:manage' | 'providers:read' | 'providers:manage';

const ROLE_PERMISSIONS: Record<string, readonly AdminPermission[]> = {
  admin: ['deposits:read', 'deposits:review', 'payments:reconcile', 'payments:settings', 'support:read', 'support:reply', 'reports:read', 'risk:read', 'risk:manage', 'users:read', 'users:manage', 'providers:read', 'providers:manage'],
  finance: ['deposits:read', 'deposits:review', 'payments:reconcile', 'reports:read', 'users:read', 'providers:read'],
  support: ['deposits:read', 'support:read', 'support:reply', 'risk:read', 'users:read'],
};

export function hasAdminPermission(role: string, permission: AdminPermission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
export function adminPermissions(role: string): readonly AdminPermission[] { return ROLE_PERMISSIONS[role] ?? []; }
