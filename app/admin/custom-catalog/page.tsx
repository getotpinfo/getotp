'use client';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, LoaderCircle, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Flag } from '@/components/Flag';
import { getCountry } from '@/lib/countries';

type Country = { code: string; name: string; dial_code: string; active: boolean };
type Service = { id: string; country_code: string; country_name: string; service_id: string; service_name: string; price_minor: number; active: boolean };

export default function CustomCatalogPage() {
  const [countries,setCountries] = useState<Country[]>([]);
  const [services,setServices] = useState<Service[]>([]);
  const [country,setCountry] = useState({code:'',name:'',dialCode:''});
  const [service,setService] = useState({countryCode:'',serviceId:'',serviceName:'',price:''});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const load = useCallback(async () => {
    try { const r=await fetch('/api/admin/custom-catalog',{cache:'no-store',credentials:'same-origin'}); const d=await r.json(); if(!r.ok) throw new Error(d.error||'Unable to load custom catalogue.'); setCountries(d.countries||[]); setServices(d.services||[]); }
    catch(e){setError(e instanceof Error?e.message:'Unable to load custom catalogue.');}
  },[]);
  useEffect(()=>{void load();},[load]);
  async function send(method:string,body:unknown) {
    setBusy(true);setError('');setMessage('');
    try { const r=await fetch('/api/admin/custom-catalog',{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}); const d=await r.json(); if(!r.ok) throw new Error(d.error||'Save failed.'); setMessage('Custom catalogue updated.'); await load(); }
    catch(e){setError(e instanceof Error?e.message:'Save failed.');} finally{setBusy(false);}
  }
  const usd=(minor:number)=>(minor/100).toFixed(2);
  return <div className="admin-card card wide">
    <div className="admin-card-head"><div><h2>Custom countries &amp; numbers</h2><p>Set the countries, provider service IDs and your customer-facing USD prices. A custom listing is marked unavailable until a matching live provider service is detected.</p></div><button className="btn btn-outline btn-sm" onClick={()=>void load()}><RefreshCw size={14}/> Refresh</button></div>
    {message&&<div role="status" className="alert alert-success"><CheckCircle2 size={16}/> {message}</div>}
    {error&&<div role="alert" className="alert alert-error"><AlertTriangle size={16}/> {error}</div>}
    <section className="plan-edit"><h3>Add or update country</h3><div className="plan-grid">
      <label className="field-label">ISO code<input className="input" placeholder="e.g. JP" maxLength={3} value={country.code} onChange={e=>{const code=e.target.value.toUpperCase();const known=getCountry(code);setCountry({code,name:country.name||(known?.name??''),dialCode:country.dialCode||(known?.dial??'')});}}/></label>
      <label className="field-label">Country name<input className="input" placeholder="Japan" value={country.name} onChange={e=>setCountry({...country,name:e.target.value})}/></label>
      <label className="field-label">Dial code<input className="input" placeholder="+81" value={country.dialCode} onChange={e=>setCountry({...country,dialCode:e.target.value})}/></label>
    </div>
    {country.code.length>=2&&<p className="muted-note" style={{display:'flex',alignItems:'center',gap:8}}><Flag code={country.code} size={20}/> {getCountry(country.code)?`${getCountry(country.code)!.name} ${getCountry(country.code)!.dial}`:'No built-in flag for this code - a neutral globe will be shown.'}{getCountry(country.code)&&country.dialCode&&country.dialCode.replace(/^\+?/,'+')!==getCountry(country.code)!.dial?<span> - dial code differs from the standard {getCountry(country.code)!.dial}</span>:null}</p>}
    <button className="btn btn-primary btn-sm" disabled={busy} onClick={()=>void send('POST',{action:'country',...country})}><Plus size={14}/> Save country</button>
    <div className="row" style={{gap:8,flexWrap:'wrap',marginTop:12}}>{countries.map(c=><span className="badge" key={c.code}><Flag code={c.code} size={14}/> {c.code} · {c.name}{!c.active?' (hidden)':''} <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={()=>void send('PATCH',{countryCode:c.code,active:!c.active})}>{c.active?'Hide':'Show'}</button></span>)}</div></section>
    <section className="plan-edit"><h3>Add or update number listing</h3><p className="muted-note">Use the exact service ID from your connected SMS provider. Price is what customers pay, in USD.</p><div className="plan-grid">
      <label className="field-label">Country<select className="input" value={service.countryCode} onChange={e=>setService({...service,countryCode:e.target.value})}><option value="">Select country</option>{countries.filter(c=>c.active).map(c=><option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}</select></label>
      <label className="field-label">Provider service ID<input className="input" value={service.serviceId} onChange={e=>setService({...service,serviceId:e.target.value})} placeholder="e.g. wa"/></label>
      <label className="field-label">Display name<input className="input" value={service.serviceName} onChange={e=>setService({...service,serviceName:e.target.value})} placeholder="WhatsApp"/></label>
      <label className="field-label">Customer price (USD)<input className="input" inputMode="decimal" value={service.price} onChange={e=>setService({...service,price:e.target.value})} placeholder="0.50"/></label>
    </div><button className="btn btn-primary btn-sm" disabled={busy} onClick={()=>{const n=Number(service.price); if(!Number.isFinite(n)||n<=0){setError('Enter a valid USD price.');return;} void send('POST',{action:'service',countryCode:service.countryCode,serviceId:service.serviceId,serviceName:service.serviceName,priceMinor:Math.round(n*100)});}}><Plus size={14}/> Save number listing</button></section>
    <section className="plan-edit"><h3>Configured listings</h3>{services.length===0&&<p className="muted-note">No custom number listings yet.</p>}
      {services.map(s=><div key={s.id} className="plan-grid" style={{alignItems:'end',borderBottom:'1px solid var(--border)',padding:'12px 0'}}>
        <div><b>{s.service_name}</b><p className="muted-note">{s.country_name} · {s.country_code} · Provider ID: {s.service_id}</p></div>
        <label className="field-label">Price (USD)<input className="input" type="number" min="0.01" step="0.01" defaultValue={usd(s.price_minor)} id={`price-${s.id}`}/></label>
        <label className="field-label">Listing status<select className="input" id={`active-${s.id}`} defaultValue={String(s.active)}><option value="true">Enabled</option><option value="false">Disabled</option></select></label>
        <div className="row"><button className="btn btn-primary btn-sm" disabled={busy} onClick={()=>{const priceEl=document.getElementById(`price-${s.id}`) as HTMLInputElement|null;const activeEl=document.getElementById(`active-${s.id}`) as HTMLSelectElement|null;const n=Number(priceEl?.value);if(!Number.isFinite(n)||n<=0){setError('Enter a valid USD price.');return;}void send('PATCH',{id:s.id,priceMinor:Math.round(n*100),active:activeEl?.value==='true'});}}>Save</button><button className="btn btn-outline btn-sm" disabled={busy} aria-label="Delete listing" onClick={()=>void send('DELETE',{id:s.id})}><Trash2 size={14}/></button></div>
      </div>)}
    </section>
  </div>;
}
