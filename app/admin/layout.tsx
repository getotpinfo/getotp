import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getUserForSessionToken, SESSION_COOKIE } from '@/lib/auth';
import { adminPermissions } from '@/lib/auth/permissions';
import { AdminShell } from '@/components/AdminShell';

export const dynamic = 'force-dynamic';

/** Staff only. The APIs enforce permissions per request; this stops everyone else from loading the admin UI at all. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  let user = null;
  try {
    const jar = await cookies();
    user = await getUserForSessionToken(jar.get(SESSION_COOKIE)?.value);
  } catch {
    user = null;
  }
  if (!user) redirect('/login');
  if (!adminPermissions(user.role).length) redirect('/dashboard');
  return <AdminShell>{children}</AdminShell>;
}
