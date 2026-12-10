import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal/LegalPage';
export const metadata: Metadata = { title: 'Refund Policy — getotp' };
export default function Refunds() {
  return (
    <LegalPage title="Refund Policy" updated="[date]">
      <h2>Numbers that receive no SMS</h2>
      <p>If a number does not receive an SMS before it expires, the order is cancelled and its price is returned to your wallet automatically. You can also cancel a number yourself from My Orders while no SMS has arrived; the refund is issued once our provider confirms the cancellation.</p>
      <h2>Numbers that receive an SMS</h2>
      <p>Once an SMS has been delivered the order is complete and is not refundable, even if the sending service rejects the code.</p>
      <h2>Failed purchases</h2>
      <p>If we cannot allocate a number, your wallet is not charged, or the charge is reversed. If a purchase is “being reconciled”, we are confirming the outcome with the provider; the result is credited or refunded automatically.</p>
      <h2>Wallet deposits</h2>
      <p>Deposits are credited to your wallet and used for purchases. [State your policy on refunding unused balances, e.g. within X days, less processor fees, after identity and anti-fraud checks.] Chargebacks may result in account suspension.</p>
      <h2>How to ask</h2>
      <p>Open a ticket in Support with your order reference (for example GT-7842). We review requests as quickly as we can.</p>
    </LegalPage>
  );
}
