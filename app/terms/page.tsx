import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal/LegalPage';
export const metadata: Metadata = { title: 'Terms of Service — getotp' };
export default function Terms() {
  return (
    <LegalPage title="Terms of Service" updated="[date]">
      <p>These terms govern your use of getotp (“we”, “us”), operated by [company legal name], [address]. By creating an account you agree to them.</p>
      <h2>1. The service</h2>
      <p>getotp provides temporary phone numbers that can receive SMS messages, so you can complete verification flows. Numbers are rented for a short time and are not yours to keep. Availability depends on third-party providers and is not guaranteed for every service or country.</p>
      <h2>2. Your account</h2>
      <p>You must be at least 18 and provide accurate details. You are responsible for activity on your account, for keeping your password, two-step verification codes and API keys secret, and for telling us promptly if you think they are compromised.</p>
      <h2>3. Wallet and payments</h2>
      <p>Prices are shown in US dollars before you buy. Wallet funds are used to pay for numbers and are not a bank account or e-money product; they do not earn interest. Deposits are processed by third-party payment providers and may be reviewed before they are credited. Wallet funds are non-transferable. See our <a href="/refunds">Refund Policy</a>.</p>
      <h2>4. Acceptable use</h2>
      <p>You must follow our <a href="/acceptable-use">Acceptable Use Policy</a>. Do not use temporary numbers for sensitive accounts such as banking, or for services that prohibit them. We may limit, suspend or close accounts that break these rules or show signs of fraud or abuse, including by applying order limits.</p>
      <h2>5. API</h2>
      <p>API access is subject to rate limits and the scopes you grant each key. You are responsible for everything done with your keys.</p>
      <h2>6. No guarantee of delivery</h2>
      <p>SMS delivery depends on the sender and carriers. If no message arrives before a number expires, the order is cancelled and refunded automatically. Beyond that, the service is provided “as is” without warranties, to the extent permitted by law.</p>
      <h2>7. Liability</h2>
      <p>To the extent permitted by law, we are not liable for indirect or consequential losses, and our total liability for any claim is limited to the amount you paid us in the 3 months before it. Nothing here limits liability that cannot be limited by law.</p>
      <h2>8. Changes and termination</h2>
      <p>We may update these terms; we will notify you of material changes. You may close your account at any time; unused wallet balance can be requested back as described in the Refund Policy, subject to anti-fraud checks.</p>
      <h2>9. Governing law</h2>
      <p>These terms are governed by the laws of [jurisdiction]. Disputes are handled in the courts of [location], unless local consumer law says otherwise.</p>
      <h2>10. Contact</h2>
      <p>[support email address]</p>
    </LegalPage>
  );
}
