'use client';
import { CircleSlash } from 'lucide-react';
import { EmptyState, PageHead } from '@/components/ui';

export default function OperatorsPage() {
  return (
    <>
      <PageHead title="Disabled Operators" desc="Mobile operators that are currently unavailable for specific services." />
      <section className="card">
        <EmptyState icon={<CircleSlash size={22} />} title="No disabled operators" desc="When an operator is temporarily unavailable for a country or service, it will be listed here with the reason so you can pick a different route." />
      </section>
    </>
  );
}
