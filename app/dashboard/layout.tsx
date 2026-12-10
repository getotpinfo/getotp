import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getUserForSessionToken, SESSION_COOKIE } from '@/lib/auth';
import { DashboardShell } from '@/components/DashboardShell';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const demo = process.env.NODE_ENV !== 'production' && process.env.GETOTP_DEMO_MODE === 'true';
  if (!demo) {
    let user = null;
    try {
      const jar = await cookies();
      user = await getUserForSessionToken(jar.get(SESSION_COOKIE)?.value);
    } catch {
      user = null;
    }
    if (!user) redirect('/login');
  }
  return <DashboardShell>{children}</DashboardShell>;
}
