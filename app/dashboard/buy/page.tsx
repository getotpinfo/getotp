'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, LoaderCircle, MessageSquare, Route, Search, ShieldCheck, Star } from 'lucide-react';
import { Flag } from '@/components/Flag';
import { useWorkspace } from '@/components/workspace';
import { countryDial, countryName, money } from '@/lib/ui/format';
import { getCountry } from '@/lib/countries';

type Service = { id: string; name: string; country: string; countryCode: string; priceMinor: number; currency: string; available: boolean; dialCode?: string };
type CountryOption = { code: string; name: string; dial: string; services: number; availableServices: number; from: number; currency: string };
const STEPS = ['Country', 'Service', 'Provider', 'Review'] as const;

export default function BuyNumberPage() {
  const router = useRouter();
  const { balanceMinor, refresh, user } = useWorkspace();
  const discount = Math.min(50, Math.max(0, user?.discountPercent ?? 0));
  const [favs, setFavs] = useState<string[]>([]);
  const [prefill, setPrefill] = useState<{ country: string; service: string } | null>(null);
  const [catalog, setCatalog] = useState<Service[]>([]);
  const [configuredCountries, setConfiguredCountries] = useState<Array<{code:string;name:string;dial_code:string}>>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [step, setStep] = useState(1);
  const [country, setCountry] = useState('');
  const [service, setService] = useState<Service | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [purchaseKey, setPurchaseKey] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('q');
    if (q) setQuery(q);
    const pc = params.get('country'); const ps = params.get('service');
    if (pc && ps) setPrefill({ country: pc.toUpperCase(), service: ps });
    fetch('/api/favorites', { cache: 'no-store', credentials: 'same-origin' }).then(r => (r.ok ? r.json() : null)).then(d => { if (d && Array.isArray(d.countries)) setFavs(d.countries); }).catch(() => undefined);
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch('/api/catalog', { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Catalog is temporarily unavailable.');
        if (!cancelled) { setCatalog(Array.isArray(data.services) ? data.services : []); setConfiguredCountries(Array.isArray(data.countries) ? data.countries : []); setState('ready'); }
      } catch (e) {
        if (!cancelled) { setError(e instanceof Error ? e.message : 'Catalog is temporarily unavailable.'); setState('error'); }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!prefill || state !== 'ready') return;
    const match = catalog.find(x => x.countryCode.toUpperCase() === prefill.country && x.name.toLowerCase() === prefill.service.toLowerCase() && x.available);
    setPrefill(null);
    if (match) { setCountry(prefill.country); setService(match); setStep(4); }
    else setError('That service is not available right now. Pick another country or service.');
  }, [prefill, state, catalog]);

  async function toggleFav(code: string) {
    const on = favs.includes(code);
    setFavs(f => (on ? f.filter(x => x !== code) : [code, ...f]));
    try {
      const r = await fetch('/api/favorites', { method: on ? 'DELETE' : 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'country', value: code }) });
      if (!r.ok) throw new Error();
    } catch { setFavs(f => (on ? [code, ...f] : f.filter(x => x !== code))); }
  }

  const countries = useMemo(() => {
    const map = new Map<string, CountryOption>();
    for (const c of configuredCountries) {
      const code = c.code.toUpperCase();
      map.set(code, { code, name: c.name, dial: c.dial_code || countryDial(code), services: 0, availableServices: 0, from: Infinity, currency: 'USD' });
    }
    for (const s of catalog) {
      const code = s.countryCode.toUpperCase();
      const row = map.get(code) ?? { code, name: getCountry(code)?.name ?? (s.country || countryName(code)), dial: countryDial(code) || s.dialCode || '', services: 0, availableServices: 0, from: Infinity, currency: s.currency };
      row.services += 1;
      if (s.available) { row.availableServices += 1; row.from = Math.min(row.from, s.priceMinor); }
      map.set(code, row);
    }
    return [...map.values()].sort((a, b) => Number(favs.includes(b.code)) - Number(favs.includes(a.code)) || b.availableServices - a.availableServices || a.name.localeCompare(b.name));
  }, [catalog, configuredCountries, favs]);

  const q = query.trim().toLowerCase();
  const countryRows = countries.filter(c => !q || c.name.toLowerCase().includes(q) || c.dial.includes(q));
  const serviceRows = catalog.filter(s => s.countryCode.toUpperCase() === country && (!q || s.name.toLowerCase().includes(q)));
  const lowest = Math.min(...catalog.filter(s => s.countryCode.toUpperCase() === country && s.available).map(s => s.priceMinor));
  const chargeMinor = service ? (discount ? Math.max(1, Math.round(service.priceMinor * (100 - discount) / 100)) : service.priceMinor) : 0;

  function go(next: number) { setStep(next); setError(''); if (next < 3) setQuery(''); }
  function back() { if (step === 1) router.push('/dashboard'); else go(step - 1); }
  function pickCountry(code: string) { setCountry(code); setService(null); setPurchaseKey(''); }

  async function buy() {
    if (!service) return;
    setBusy(true); setError('');
    const key = purchaseKey || crypto.randomUUID();
    setPurchaseKey(key);
    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify({ serviceId: service.id, serviceName: service.name, countryCode: service.countryCode, maxPriceMinor: service.priceMinor }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Purchase could not be completed.');
      await refresh();
      if (response.status === 202 || data.pendingReconciliation) { router.push('/dashboard/orders?notice=reconciling'); return; }
      setPurchaseKey('');
      router.push('/dashboard/orders?notice=created');
    } catch (e) {
      setPurchaseKey('');
      setError(e instanceof Error ? e.message : 'Purchase failed.');
    } finally { setBusy(false); }
  }

  const canNext = step === 1 ? Boolean(country) : step === 2 ? Boolean(service) : true;

  return (
    <div className="wizard-card card">
      <div className="wizard-head">
        <button onClick={back} className="icon-btn" aria-label="Back"><ArrowLeft size={19} /></button>
        <h1>Buy Number</h1>
      </div>

      <ol className="stepper" aria-label="Progress">
        {STEPS.map((label, i) => {
          const n = i + 1;
          const status = n === step ? 'current' : n < step ? 'done' : 'todo';
          return (
            <li key={label} className={status} aria-current={n === step ? 'step' : undefined}>
              <span>{n < step ? <Check size={12} strokeWidth={3} /> : n}</span>{label}
            </li>
          );
        })}
      </ol>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {(step === 1 || step === 2) && (
        <label className="search-field">
          <Search size={16} />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder={step === 1 ? 'Search countries...' : 'Search services...'} />
        </label>
      )}

      {step === 1 && (
        state === 'loading' ? <p className="wizard-note"><LoaderCircle className="spin" size={16} /> Loading available countries…</p>
        : state === 'error' ? <p className="wizard-note">Countries could not be loaded right now. Please try again shortly.</p>
        : countryRows.length === 0 ? <p className="wizard-note">No countries match your search.</p>
        : (
          <ul className="pick-list" role="listbox" aria-label="Countries">
            {countryRows.map(c => (
              <li key={c.code} className="pick-li">
                <button type="button" className={`fav-btn${favs.includes(c.code) ? ' on' : ''}`} aria-pressed={favs.includes(c.code)} aria-label={`${favs.includes(c.code) ? 'Remove' : 'Add'} ${countryName(c.code)} ${favs.includes(c.code) ? 'from' : 'to'} favourites`} onClick={() => void toggleFav(c.code)}><Star size={16} /></button>
                <button role="option" aria-selected={country === c.code} className={`pick-row${country === c.code ? ' selected' : ''}`} onClick={() => pickCountry(c.code)}>
                  <Flag code={c.code} size={30} />
                  <b>{c.name}</b>
                  <span className="dial">{c.dial}</span>
                  <span className="count">{c.availableServices > 0 ? `${c.availableServices} available` : 'Unavailable'}</span>
                  <span className="from">{Number.isFinite(c.from) ? `From ${money(c.from, c.currency)}` : '—'}</span>
                  <i className="radio">{country === c.code && <Check size={11} strokeWidth={3.2} />}</i>
                </button>
              </li>
            ))}
          </ul>
        )
      )}

      {step === 2 && (
        serviceRows.length === 0 ? <p className="wizard-note">No services are configured for this country yet. Choose another country or contact support.</p> : (
          <ul className="pick-list" role="listbox" aria-label="Services">
            {serviceRows.map(s => (
              <li key={`${s.countryCode}-${s.id}`}>
                <button role="option" aria-selected={service?.id === s.id} disabled={!s.available} className={`pick-row${service?.id === s.id ? ' selected' : ''}`} onClick={() => { setService(s); setPurchaseKey(''); }}>
                  <span className="svc-icon"><MessageSquare size={16} /></span>
                  <b>{s.name}{s.available && s.priceMinor === lowest && serviceRows.length > 1 && <em className="pill-best">Lowest price</em>}</b>
                  <span className="count">{s.available ? 'Available' : 'Unavailable'}</span>
                  <span className="from">{money(s.priceMinor, s.currency)}</span>
                  <i className="radio">{service?.id === s.id && <Check size={11} strokeWidth={3.2} />}</i>
                </button>
              </li>
            ))}
          </ul>
        )
      )}

      {step === 3 && (
        <ul className="pick-list">
          <li>
            <div className="pick-row selected static">
              <span className="svc-icon"><Route size={16} /></span>
              <span className="grow"><b>Best available route</b><small>getotp picks the best live route for this service and automatically falls back to a backup provider if one is unavailable.</small></span>
              <i className="radio"><Check size={11} strokeWidth={3.2} /></i>
            </div>
          </li>
        </ul>
      )}

      {step === 4 && service && (
        <div className="review">
          <dl>
            <div><dt>Country</dt><dd><Flag code={service.countryCode} size={18} /> {countryName(service.countryCode, service.country)} <span className="dial">{countryDial(service.countryCode)}</span></dd></div>
            <div><dt>Service</dt><dd>{service.name}</dd></div>
            <div><dt>Route</dt><dd>Best available route</dd></div>
            {discount > 0 && <div><dt>Standard price</dt><dd>{money(service.priceMinor, service.currency)}</dd></div>}
            {discount > 0 && <div><dt>{user?.planName ?? 'Plan'} discount</dt><dd>−{discount}%</dd></div>}
            <div><dt>{discount > 0 ? 'You pay' : 'Price'}</dt><dd className="strong">{money(chargeMinor, service.currency)}</dd></div>
            <div><dt>Wallet balance</dt><dd>{money(balanceMinor)}</dd></div>
          </dl>
          <p className="fine"><ShieldCheck size={14} /> Availability and the final price are confirmed at purchase time. Do not use temporary numbers for sensitive accounts or for services that prohibit them.</p>
        </div>
      )}

      {step < 4 ? (
        <button className="btn btn-primary btn-block btn-lg" disabled={!canNext} onClick={() => go(step + 1)}>Next <ArrowRight size={16} /></button>
      ) : (
        <button className="btn btn-primary btn-block btn-lg" disabled={busy || !service || !service.available || balanceMinor < chargeMinor} onClick={buy}>
          {busy ? <><LoaderCircle className="spin" size={16} /> Processing…</> : <>Get number{service ? ` · ${money(chargeMinor, service.currency)}` : ''}</>}
        </button>
      )}
      {step === 4 && service && balanceMinor < chargeMinor && <p className="wizard-note" role="status">Your wallet balance is too low. <a href="/dashboard/top-up" className="l-link">Add funds to get this number.</a></p>}
    </div>
  );
}
