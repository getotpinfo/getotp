import test from 'node:test';
import assert from 'node:assert/strict';
import { hasAdminPermission } from '../lib/auth/permissions.ts';

test('admin has every supported operational permission', () => {
  assert.equal(hasAdminPermission('admin', 'deposits:read'), true);
  assert.equal(hasAdminPermission('admin', 'deposits:review'), true);
  assert.equal(hasAdminPermission('admin', 'payments:reconcile'), true);
  assert.equal(hasAdminPermission('admin', 'payments:settings'), true);
  assert.equal(hasAdminPermission('admin', 'providers:manage'), true);
});
test('finance can review deposits and reconcile payments but cannot change payment settings', () => {
  assert.equal(hasAdminPermission('finance', 'deposits:read'), true);
  assert.equal(hasAdminPermission('finance', 'deposits:review'), true);
  assert.equal(hasAdminPermission('finance', 'payments:reconcile'), true);
  assert.equal(hasAdminPermission('finance', 'payments:settings'), false);
  assert.equal(hasAdminPermission('finance', 'providers:manage'), false);
});
test('support is read-only and customer/unknown roles have no admin permissions', () => {
  assert.equal(hasAdminPermission('support', 'deposits:read'), true);
  assert.equal(hasAdminPermission('support', 'deposits:review'), false);
  assert.equal(hasAdminPermission('customer', 'deposits:read'), false);
  assert.equal(hasAdminPermission('owner', 'payments:settings'), false);
});

test('admin navigation does not expose privileged links while permissions are unresolved', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('../components/AdminShell.tsx', import.meta.url), 'utf8');
  assert.match(source, /perms !== null && perms\.includes\(i\.perm\)/);
  assert.doesNotMatch(source, /perms === null \|\| perms\.includes/);
});
