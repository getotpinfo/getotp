import { notFound } from 'next/navigation';
import { AdminResource } from '@/components/AdminResource';
import { RESOURCES } from '@/lib/ui/admin-resources';

export default async function AdminResourcePage({ params }: { params: Promise<{ resource: string }> }) {
  const { resource } = await params;
  if (!RESOURCES.includes(resource)) notFound();
  return <AdminResource resource={resource} />;
}
