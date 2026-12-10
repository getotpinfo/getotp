'use client';

import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Clock3, MessageSquareText, Radio, ShieldCheck, Smartphone, Zap } from 'lucide-react';

type DemoSession = {
  service: string;
  country: string;
  flag: string;
  number: string;
  code: string;
  receivedAt: string;
};

const services = ['Messaging', 'Social', 'Marketplace', 'Cloud'];
const numberPool = [
  '+1 (202) 555-0142', '+1 (415) 555-0176', '+1 (312) 555-0198', '+1 (646) 555-0117',
  '+44 7700 900123', '+31 6 1234 5678', '+1 (628) 555-0291', '+1 (503) 555-0184',
];
const countries = [
  { name: 'United States', flag: '🇺🇸' },
  { name: 'United Kingdom', flag: '🇬🇧' },
  { name: 'Netherlands', flag: '🇳🇱' },
  { name: 'Canada', flag: '🇨🇦' },
];
const randomCode = () => String(Math.floor(100000 + Math.random() * 900000));
const initialSessions: DemoSession[] = [
  { service: 'Messaging', country: 'United States', flag: '🇺🇸', number: '+1 (202) 555-0142', code: '482193', receivedAt: 'just now' },
  { service: 'Social', country: 'Canada', flag: '🇨🇦', number: '+1 (415) 555-0176', code: '716204', receivedAt: 'a moment ago' },
  { service: 'Marketplace', country: 'United Kingdom', flag: '🇬🇧', number: '+44 7700 900123', code: '395821', receivedAt: 'just now' },
  { service: 'Cloud', country: 'Netherlands', flag: '🇳🇱', number: '+31 6 1234 5678', code: '628407', receivedAt: 'a moment ago' },
];

function makeSessions(): DemoSession[] {
  return services.map((service, index) => {
    const country = countries[Math.floor(Math.random() * countries.length)];
    const number = numberPool[Math.floor(Math.random() * numberPool.length)];
    return { service, country: country.name, flag: country.flag, number, code: randomCode(), receivedAt: index % 2 === 0 ? 'just now' : 'a moment ago' };
  });
}

const steps = [
  { title: 'Number assigned', detail: 'A line is ready', icon: Smartphone },
  { title: 'Waiting for SMS', detail: 'Listening for a message', icon: Radio },
  { title: 'SMS received', detail: 'A sample code arrived', icon: MessageSquareText },
  { title: 'Code ready', detail: 'Demo flow completed', icon: CheckCircle2 },
];

export function HeroMock() {
  const [sessions, setSessions] = useState<DemoSession[]>(initialSessions);
  const [cycle, setCycle] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setSessions(makeSessions());
    const timer = window.setInterval(() => {
      setSessions(makeSessions());
      setCycle(value => value + 1);
    }, 4200);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section className="live-demo" aria-label="Animated sample SMS flow">
      <div className="live-demo-head">
        <div>
          <span className="live-demo-eyebrow"><span className="live-dot" /> LIVE UI PREVIEW</span>
          <h2>See how GetOTP works</h2>
          <p>One simple flow, from number assignment to message received.</p>
        </div>
        <span className="demo-label"><Radio size={13} /> SIMULATED DATA</span>
      </div>

      <div className="demo-steps" aria-hidden="true">
        {steps.map((step, index) => {
          const Icon = step.icon;
          return (
            <div className={`demo-step ${index === 3 ? 'is-complete' : ''}`} key={step.title}>
              <span className="demo-step-icon"><Icon size={17} /></span>
              <span className="demo-step-copy"><b>{step.title}</b><small>{step.detail}</small></span>
              {index < steps.length - 1 && <span className="demo-step-line" />}
            </div>
          );
        })}
      </div>

      <div className="demo-cards" key={cycle}>
        {sessions.map((session, index) => (
          <article className={`demo-card demo-card-${index + 1}`} key={`${session.service}-${index}`}>
            <span className="demo-sim-tag"><span /> PHYSICAL SIM</span>
            <div className="demo-service-row">
              <span className="demo-service-icon"><MessageSquareText size={19} /></span>
              <span className="demo-service-copy"><b>{session.service}</b><small>Non-VoIP · {session.country}</small></span>
              <span className="demo-live-pill">LIVE</span>
            </div>
            <div className="demo-card-rule" />
            <div className="demo-number">{session.flag} <b>{session.number}</b></div>
            <small className="demo-rented">Rented {session.receivedAt}</small>

            {index === 0 && (
              <div className="demo-status-box"><span className="demo-spinner" /> <span>Allocating sample number…</span></div>
            )}
            {index === 1 && (
              <div className="demo-waiting">
                <span className="demo-signal"><i /><i /><i /><i /></span>
                <span>Waiting for incoming SMS…</span>
                <div className="demo-code-slots">{Array.from({ length: 6 }).map((_, i) => <i key={i} />)}</div>
              </div>
            )}
            {index === 2 && (
              <div className="demo-received">
                <div className="demo-message"><b>{session.service.toUpperCase()} · {session.receivedAt.toUpperCase()}</b><p>Your sample verification code is <strong>{session.code}</strong>. This is demonstration content.</p></div>
                <div className="demo-digits">{session.code.split('').map((digit, i) => <i key={`${digit}-${i}`}>{digit}</i>)}</div>
              </div>
            )}
            {index === 3 && (
              <div className="demo-complete">
                <div><Check size={15} /><span>Sample code received</span></div>
                <div className="demo-digits success">{session.code.split('').map((digit, i) => <i key={`${digit}-${i}`}>{digit}</i>)}</div>
              </div>
            )}
            <div className="demo-card-foot"><span><Check size={13} /></span>{index < 2 ? 'Listening for incoming SMS' : 'Sample message displayed'}</div>
          </article>
        ))}
      </div>

      <div className="demo-metrics">
        <div><span className="demo-metric-icon"><ShieldCheck size={20} /></span><span><b>Secure by design</b><small>Privacy-focused flows</small></span></div>
        <div><span className="demo-metric-icon"><Zap size={20} /></span><span><b>Real-time updates</b><small>Live status feedback</small></span></div>
        <div><span className="demo-metric-icon"><Clock3 size={20} /></span><span><b>Clear order status</b><small>Track every step</small></span></div>
        <div className="demo-metric-note">Demo numbers and codes change automatically.</div>
      </div>
    </section>
  );
}
