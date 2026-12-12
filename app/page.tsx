import Link from 'next/link';
import {
  ArrowRight, ChevronDown, Check, Code2, Globe2, Headphones, LockKeyhole, MessageCircle, Send, ShieldCheck, Twitter,
  UserRound, Wallet, Zap, MessageSquareText, BadgeCheck, Search,
} from 'lucide-react';
import { Flag } from '@/components/Flag';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Logo, LogoMark } from '@/components/Logo';
import { HeroMock } from '@/components/landing/HeroMock';
import { MobileNav } from '@/components/landing/MobileNav';
import { getLandingContent } from '@/lib/landing';
import { formatPlanPrice, getPlans } from '@/lib/pricing';

// Plans come from the database; the page is re-generated at most every 5 minutes.
export const revalidate = 300;

export const metadata = {
  title: 'getotp — Get Verified Anywhere in the World',
  description: 'Get virtual phone numbers and receive SMS online for supported services in the USA, India, China, South Korea, UAE, Saudi Arabia, Switzerland and Mexico. Check live availability and transparent pricing.',
  keywords: ['virtual phone numbers','SMS verification numbers','USA virtual number','India virtual number','China virtual number','South Korea virtual number','UAE virtual number','Saudi Arabia virtual number','Switzerland virtual number','Mexico virtual number','Asian SMS numbers','receive SMS online'],
};

const highlights = [
  { icon: Zap, title: 'Instant Delivery', sub: '(Usually within minutes)' },
  { icon: ShieldCheck, title: 'Secure & Private', sub: 'Your data is safe' },
  { icon: Code2, title: 'Developer API', sub: 'For advanced users' },
];
const steps = [
  { icon: UserRound, title: '1. Create Account', text: 'Sign up in seconds and verify your email.' },
  { icon: Wallet, title: '2. Choose a Number', text: 'Select a country and service that fits your needs.' },
  { icon: MessageSquareText, title: '3. Receive SMS', text: 'Get your number and receive SMS instantly.' },
  { icon: BadgeCheck, title: '4. Complete Verification', text: 'Use the code to verify your account or service.' },
];
const trust = [
  { icon: ShieldCheck, title: 'Your Privacy Matters', text: 'We never share your personal data or message content.' },
  { icon: LockKeyhole, title: 'Bank-Level Security', text: 'Advanced encryption and 24/7 monitoring.' },
  { icon: Headphones, title: '24/7 Support', text: 'Our team is always here to help you.' },
  { icon: Code2, title: 'Powerful API', text: 'Integrate with our API for automated workflows.' },
];

export default async function LandingPage() {
  const [plans, landing] = await Promise.all([getPlans(), getLandingContent()]);
  const { faqs, countries, countryCount } = landing;
  const coverage = countryCount ? { title: `${countryCount} Countries`, sub: 'Currently available' } : { title: 'Global Coverage', sub: 'Many countries' };
  return (
    <div className="landing">
      <header className="l-header" id="home">
        <div className="l-container l-header-in">
          <Logo size={36} />
          <nav aria-label="Primary">
            <a href="#home" className="active">Home</a>
            <a href="#pricing">Pricing</a>
            <a href="#how-it-works">How It Works</a>
            <a href="#faq">FAQ</a>
            <a href="#contact">Contact</a>
          </nav>
          <div className="l-header-cta">
            <ThemeToggle />
            <Link href="/login" className="btn btn-outline">Login</Link>
            <Link href="/signup" className="btn btn-primary">Get Started <ArrowRight size={14} /></Link>
          </div>
          <MobileNav />
        </div>
      </header>

      <section className="l-hero" id="main" tabIndex={-1}>
        <div className="l-container l-hero-in">
          <div className="l-hero-copy">
            <p className="l-chip">Global Phone Numbers <i>•</i> SMS Verification <i>•</i> Secure &amp; Reliable</p>
            <h1>Get Verified Anywhere in the World</h1>
            <p className="l-lead">Get temporary phone numbers and receive SMS for verification, account setup and more. Fast, secure and hassle-free.</p>
            <div className="l-hero-actions">
              <Link href="/signup" className="btn btn-primary btn-lg">Buy Number <ArrowRight size={16} /></Link>
              <a href="#pricing" className="btn btn-outline btn-lg">View Pricing</a>
            </div>
            <ul className="l-highlights">
              {[{ icon: Globe2, ...coverage }, ...highlights].map(h => (
                <li key={h.title}><span><h.icon size={19} strokeWidth={1.7} /></span><b>{h.title}</b><small>{h.sub}</small></li>
              ))}
            </ul>
          </div>
          <div className="l-hero-visual"><HeroMock /></div>
        </div>
      </section>

      {landing.serviceNames.length > 0 && (
        <section className="l-platforms" aria-labelledby="platforms-title">
          <div className="l-container">
            <h2 className="l-platforms-title" id="platforms-title">SERVICES AVAILABLE ON GETOTP</h2>
          </div>
          <div className="l-marquee" aria-label={`Available services: ${landing.serviceNames.join(', ')}`}>
            <div className="l-marquee-track">
              {[0, 1].map(copy => (
                <div className="l-marquee-group" key={copy} aria-hidden={copy === 1}>
                  {landing.serviceNames.map(name => <span className="l-service-wordmark" key={`${copy}-${name}`}>{name}</span>)}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="l-section" id="how-it-works">
        <div className="l-container">
          <p className="l-kicker center">HOW IT WORKS</p>
          <h2 className="l-h2 center">Get Started in 4 Simple Steps</h2>
          <p className="l-sub center">Receive SMS verification codes in minutes. No complicated setup.</p>
          <ol className="l-steps">
            {steps.map((s, i) => (
              <li key={s.title}>
                <article className="l-step"><span className="l-step-icon"><s.icon size={20} strokeWidth={1.8} /></span><h3>{s.title}</h3><p>{s.text}</p></article>
                {i < steps.length - 1 && <ArrowRight className="l-step-arrow" size={14} />}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="l-container l-duo" id="pricing">
        <div className="l-panel">
          <p className="l-kicker">POPULAR COUNTRIES</p>
          <h2 className="l-h3">{countryCount ? `Numbers Available in ${countryCount} Countries` : 'Numbers Available Worldwide'}</h2>
          <p className="l-panel-sub">Browse virtual numbers across Asia, the Middle East, Europe and the Americas, including India, China, South Korea, the UAE, Saudi Arabia, Switzerland, Mexico and the USA. Availability depends on live provider inventory.</p>
          <div className="l-search"><Search size={15} /><span>Search countries...</span></div>
          <ul className="l-country-list" tabIndex={0} aria-label="Countries (scrollable)">
            {countries.map(c => (
              <li key={c.code}><Flag code={c.code} size={26} /><b>{c.name}</b><span>{c.dial}</span><span>{c.services !== null ? `${c.services} services` : ''}</span><em>{c.fromMinor !== null ? `From ${formatPlanPrice(c.fromMinor)}` : ''}</em></li>
            ))}
          </ul>
          <Link href="/signup" className="l-link">View all countries <ArrowRight size={13} /></Link>
        </div>
        <div className="l-panel">
          <p className="l-kicker">SIMPLE &amp; TRANSPARENT</p>
          <h2 className="l-h3">Flexible Pricing Plans</h2>
          <p className="l-panel-sub">Competitive rates with no hidden fees. Pay only for what you use.</p>
          <div className="l-plans">
            {plans.map(p => (
              <article key={p.name} className={`l-plan${p.featured ? ' featured' : ''}`}>
                {p.featured && <span className="l-plan-badge">Most Popular</span>}
                <h3>{p.name}</h3><small>{p.tagline}</small>
                <p className="l-price"><b>{formatPlanPrice(p.priceMinor)}</b> <span>/ number</span></p>
                <ul>{p.features.map(f => <li key={f}><Check size={12} strokeWidth={2.6} />{f}</li>)}</ul>
                <Link href="/signup" className={`btn btn-sm btn-block ${p.featured ? 'btn-primary' : 'btn-outline'}`}>Get Started</Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="l-container l-faq" aria-labelledby="coverage-title">
        <p className="l-kicker center">INTERNATIONAL COVERAGE</p>
        <h2 className="l-h2 center sm" id="coverage-title">Virtual Numbers Across Asia and Worldwide</h2>
        <p className="l-sub center">Explore SMS-capable virtual numbers for supported services in India, China, South Korea, Indonesia and the Philippines, plus the United Arab Emirates, Saudi Arabia, Switzerland, Mexico and the United States. Live availability varies by country and service, and unavailable listings cannot be purchased.</p>
      </section>

      <section className="l-container l-faq" id="faq">
        <p className="l-kicker center">FAQ</p>
        <h2 className="l-h2 center sm">Frequently Asked Questions</h2>
        <div className="l-faq-list">
          {faqs.map(f => <details key={f.question} className="faq"><summary>{f.question}<ChevronDown size={16} /></summary><p>{f.answer}</p></details>)}
        </div>
      </section>

      <section className="l-container l-trust">
        {trust.map(t => (
          <div key={t.title}><span><t.icon size={18} strokeWidth={1.7} /></span><div><b>{t.title}</b><p>{t.text}</p></div></div>
        ))}
      </section>

      <section className="l-container" id="contact">
        <div className="l-cta">
          <span className="l-cta-mark"><LogoMark size={64} /></span>
          <div><h2>Ready to Get Started?</h2><p>Join thousands of users who trust getotp for their verification needs.</p></div>
          <Link href="/signup" className="btn btn-primary btn-lg">Create Your Account <ArrowRight size={16} /></Link>
        </div>
      </section>

      <footer className="l-footer">
        <div className="l-container l-footer-in">
          <Logo size={26} />
          <nav aria-label="Footer"><a href="#home">Home</a><a href="#pricing">Pricing</a><a href="#how-it-works">How It Works</a><a href="#faq">FAQ</a><a href="#contact">Contact</a><Link href="/docs/api">API</Link></nav>
          <nav aria-label="Legal" className="l-legal"><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link><Link href="/acceptable-use">Acceptable Use</Link><Link href="/refunds">Refunds</Link></nav>
          <div className="socials" aria-label="Social"><Twitter size={15} /><MessageCircle size={15} /><Send size={15} /></div>
          <p>© 2026 getotp. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
