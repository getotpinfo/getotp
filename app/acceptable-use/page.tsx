import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal/LegalPage';
export const metadata: Metadata = { title: 'Acceptable Use Policy — getotp' };
export default function AcceptableUse() {
  return (
    <LegalPage title="Acceptable Use Policy" updated="[date]">
      <p>getotp exists to help people protect their privacy and test or register services. You agree not to misuse it.</p>
      <h2>You must not</h2>
      <ul>
        <li>Use numbers for fraud, scams, phishing, harassment, stalking or any unlawful purpose.</li>
        <li>Create accounts at scale to evade bans, abuse sign-up promotions or manipulate ratings, votes or advertising.</li>
        <li>Use numbers to verify banking, payment, government or other regulated identity services, or any service whose terms prohibit temporary or virtual numbers.</li>
        <li>Receive messages that contain content you are not allowed to receive, or attempt to obtain other people’s messages or numbers.</li>
        <li>Resell access to the service, bypass rate limits or order limits, or probe the platform for vulnerabilities without our written permission.</li>
        <li>Share your account or API keys, or use automation that degrades the service for others.</li>
      </ul>
      <h2>Enforcement</h2>
      <p>We monitor for abuse patterns (for example unusually many orders or refunds). We may apply order limits, hold or reverse transactions, suspend accounts and report unlawful activity to the authorities. Funds may be withheld where we reasonably suspect fraud.</p>
      <h2>Reporting</h2>
      <p>Report abuse to [abuse email address].</p>
    </LegalPage>
  );
}
