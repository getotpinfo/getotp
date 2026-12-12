import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('system settings API accepts the UI resource key and legacy system key', async () => {
  const source = await readFile(new URL('../app/api/admin/data/route.ts', import.meta.url), 'utf8');
  assert.match(source, /requestedResource === 'settings' \? 'system' : requestedResource/);
  assert.match(source, /resource === 'system'/);
});

test('reconciliation page requests a no-cache authenticated status-specific queue', async () => {
  const source = await readFile(new URL('../app/admin/reconciliation/page.tsx', import.meta.url), 'utf8');
  assert.match(source, /useState<.*>\('pending'\)/); // default queue
  assert.match(source, /credentials:'same-origin'/);
  assert.match(source, /cache:'no-store'/);
  assert.match(source, /'pending','resolved','failed','dismissed'/);
});
