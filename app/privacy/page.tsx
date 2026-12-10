import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal/LegalPage';
export const metadata: Metadata = { title: 'Privacy Policy — getotp' };
export default function Privacy() {
  return (
    <LegalPage title="Privacy Policy" updated="[date]">
      <p>This policy explains what personal data getotp collects, why, and your choices. The controller is [company legal name], [address]; contact [privacy email address].</p>
      <h2>What we collect</h2>
      <ul>
        <li><b>Account data:</b> name, email address, a salted password hash, language and currency preferences, and (if you turn it on) an encrypted two-step verification secret.</li>
        <li><b>Order data:</b> the numbers you rent and the SMS messages they receive. Phone numbers and message text are encrypted at rest.</li>
        <li><b>Payment data:</b> deposit amounts, references and status. Card and bank details are handled by our payment providers and are not stored by us.</li>
        <li><b>Security and device data:</b> sign-in sessions with browser type and IP address, rate-limit counters and audit logs.</li>
        <li><b>Support data:</b> tickets and messages you send us.</li>
      </ul>
      <h2>How we use it</h2>
      <p>To run the service (provide numbers, process payments and refunds), keep it secure (fraud prevention, abuse limits, session management), send account emails (verification, deposits, refunds, low balance, support replies — you can turn non-essential emails off in Settings), and meet legal obligations.</p>
      <h2>Who we share it with</h2>
      <p>SMS number providers (the service and country you buy), payment processors, our email delivery provider, hosting and database providers, and error-monitoring services if enabled. We do not sell personal data. We may disclose data when required by law.</p>
      <h2>Retention</h2>
      <p>Messages and orders are kept for [retention period] and then deleted or anonymised; financial records are kept for as long as accounting law requires. Expired sessions and password-reset tokens are removed regularly.</p>
      <h2>Your rights</h2>
      <p>Depending on where you live you may have the right to access, correct, export or delete your data, and to object to or restrict processing. Contact us at [privacy email address]. You can also sign out other devices and turn on two-step verification in Settings.</p>
      <h2>International transfers</h2>
      <p>Our providers may process data outside your country. Where required we rely on appropriate safeguards. [Describe safeguards.]</p>
      <h2>Cookies</h2>
      <p>We use one essential, HTTP-only cookie to keep you signed in and a browser-storage setting to remember your light/dark choice. We do not use advertising cookies.</p>
    </LegalPage>
  );
}
