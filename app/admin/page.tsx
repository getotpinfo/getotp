import { redirect } from 'next/navigation';

// /admin has no page of its own; send staff to the first screen. The layout and APIs still enforce permissions.
export default function AdminIndex() {
  redirect('/admin/users');
}
