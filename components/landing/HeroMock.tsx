'use client';

import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Clock3, MessageSquareText, Radio, ShieldCheck, Smartphone, Zap } from 'lucide-react';
import { Flag } from '@/components/Flag';
import { DEMO_NUMBER_RECORDS, resolveDemoRecord } from '@/lib/countries';

/**
 * ILLUSTRATIVE ONLY. These records are fictional sample numbers and are never allocated to customers.
 * Each record is one complete unit (country, flag, dial code, number, service, code) taken from
 * lib/countries.ts; nothing here is randomised independently, so a flag can never sit beside a number
 * from a different country. Rendering is deterministic (first record on server and client), which
 * avoids hydration mismatches; rotation only starts after mount.
 */
const RECORDS = DEMO_NUMBER_RECORDS.map(resolveDemoRecord);
const ROTATE_MS = 4200;
const STAGE_AGE = ['just now', 'a moment ago', 'just now', 'a moment ago'];

const steps = [
  { title: 'Number assigned', detail: 'A line is ready', icon: Smartphone },
  { title: 'Waiting for SMS', detail: 'Listening for a message', icon: Radio },
  { title: 'SMS received', detail: 'A sample code arrived', icon: MessageSquareText },
  { title: 'Code ready', detail: 'Demo flow completed', icon: CheckCircle2 },
];

export function HeroMock() {
  const [index, setIndex] = useState(0);
  const record = RECORDS[index];

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number | undefined;
    const stop = () => { if (timer !== undefined) { window.clearInterval(timer); timer = undefined; } };
    const sync = () => {
      stop();
      if (reduce.matches || document.hidden) return;
      timer = window.setInterval(() => setIndex(value => (value + 1) % RECORDS.length), ROTATE_MS);
    };
    sync();
    reduce.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => { stop(); reduce.removeEventListener('change', sync); document.removeEventListener('visibilitychange', sync); };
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

      <div className="demo-cards" key={index} data-demo-country={record.iso}>
        {STAGE_AGE.map((receivedAt, stage) => (
          <article className={`demo-card demo-card-${stage + 1}`} key={stage} data-demo="true">
            <span className="demo-sim-tag"><span /> PHYSICAL SIM</span>
            <div className="demo-service-row">
              <span className="demo-service-icon"><MessageSquareText size={19} /></span>
              <span className="demo-service-copy"><b>{record.service}</b><small title={`${record.name} (${record.dial})`}>Non-VoIP · {record.name}</small></span>
              <span className="demo-live-pill">LIVE</span>
            </div>
            <div className="demo-card-rule" />
            <div className="demo-number"><Flag code={record.iso} size={16} title={`${record.name} flag`} /> <b>{record.number}</b></div>
            <small className="demo-rented">Sample number · {receivedAt}</small>

            {stage === 0 && (
              <div className="demo-status-box"><span className="demo-spinner" /> <span>Allocating sample number…</span></div>
            )}
            {stage === 1 && (
              <div className="demo-waiting">
                <span className="demo-signal"><i /><i /><i /><i /></span>
                <span>Waiting for incoming SMS…</span>
                <div className="demo-code-slots">{Array.from({ length: 6 }).map((_, i) => <i key={i} />)}</div>
              </div>
            )}
            {stage === 2 && (
              <div className="demo-received">
                <div className="demo-message"><b>{record.service.toUpperCase()} · {receivedAt.toUpperCase()}</b><p>Your sample verification code is <strong>{record.code}</strong>. This is demonstration content.</p></div>
                <div className="demo-digits">{record.code.split('').map((digit, i) => <i key={`${digit}-${i}`}>{digit}</i>)}</div>
              </div>
            )}
            {stage === 3 && (
              <div className="demo-complete">
                <div><Check size={15} /><span>Sample code received</span></div>
                <div className="demo-digits success">{record.code.split('').map((digit, i) => <i key={`${digit}-${i}`}>{digit}</i>)}</div>
              </div>
            )}
            <div className="demo-card-foot"><span><Check size={13} /></span>{stage < 2 ? 'Listening for incoming SMS' : 'Sample message displayed'}</div>
          </article>
        ))}
      </div>

      <div className="demo-metrics">
        <div><span className="demo-metric-icon"><ShieldCheck size={20} /></span><span><b>Secure by design</b><small>Privacy-focused flows</small></span></div>
        <div><span className="demo-metric-icon"><Zap size={20} /></span><span><b>Real-time updates</b><small>Live status feedback</small></span></div>
        <div><span className="demo-metric-icon"><Clock3 size={20} /></span><span><b>Clear order status</b><small>Track every step</small></span></div>
        <div className="demo-metric-note">Demo numbers are fictional samples, not real allocations.</div>
      </div>
    </section>
  );
}
