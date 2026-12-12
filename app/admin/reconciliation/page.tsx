'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, CheckCircle2, LoaderCircle, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';

type Task = { task_id:string; reason:string; task_status:string; attempts:number; created_at:string; payment_id:string; provider:string; provider_reference:string|null; amount_minor:number|string; currency:string; payment_status:string; email:string };

export default function ReconciliationPage() {
  const [tasks,setTasks] = useState<Task[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [notes,setNotes] = useState<Record<string,string>>({});
  const [busy,setBusy] = useState('');
  const [status,setStatus] = useState<'pending'|'resolved'|'failed'|'dismissed'>('pending');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const response = await fetch(`/api/admin/reconciliation?status=${status}`,{cache:'no-store',credentials:'same-origin',headers:{'Accept':'application/json'}}); const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Unable to load reconciliation queue'); setTasks(data.tasks || []); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to load reconciliation queue'); }
    finally { setLoading(false); }
  },[status]);
  useEffect(() => { void load(); },[load]);
  async function resolve(task:Task,action:'reconcile'|'dismiss') {
    const note = (notes[task.task_id] || '').trim();
    if (note.length < 5) { setError('Add a review note of at least 5 characters before resolving a task.'); return; }
    setBusy(task.task_id); setError('');
    try { const response = await fetch('/api/admin/reconciliation',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({taskId:task.task_id,action,note})}); const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Could not resolve task'); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not resolve task'); }
    finally { setBusy(''); }
  }
  return <><div className="admin-toolbar"><div className="flex flex-wrap gap-2">{(['pending','resolved','failed','dismissed'] as const).map(value=><button key={value} onClick={()=>setStatus(value)} className={`btn btn-sm ${status===value?'btn-primary':'btn-outline'}`}>{value[0].toUpperCase()+value.slice(1)}</button>)}</div><button onClick={() => void load()} className="btn btn-outline btn-sm" disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
    <div className="mx-auto max-w-6xl px-5 py-8"><div className="mb-6 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertTriangle className="shrink-0" size={20}/><p>Never mark a payment as paid based on a screenshot, customer claim or support note. Verify checks the configured payment provider directly and credits only after provider-side verification. Dismiss never credits the wallet.</p></div>
    {error && <div role="alert" className="mb-5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    {loading ? <div className="flex items-center gap-2 py-16 text-slate-500"><LoaderCircle className="animate-spin"/> Loading queue…</div> : tasks.length===0 ? <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center"><CheckCircle2 className="mx-auto text-emerald-600" size={32}/><h2 className="mt-3 font-bold">No {status} reconciliation tasks</h2><p className="mt-1 text-sm text-slate-500">Payment events in this state will appear here when recorded by the backend.</p></div> : <div className="space-y-4">{tasks.map(task => <article key={task.task_id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-bold">{task.currency} {(Number(task.amount_minor)/100).toFixed(2)} · {task.provider}</p><p className="mt-1 text-sm text-slate-500">{task.email} · Payment {task.payment_id}</p><p className="mt-1 text-xs text-slate-400">Created {new Date(task.created_at).toLocaleString()} · Attempts {task.attempts}</p></div><span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">{task.payment_status}</span></div><p className="mt-3 text-sm">{task.reason}</p><p className="mt-1 break-all text-xs text-slate-500">Provider reference: {task.provider_reference || 'Not yet known; automated reconciliation cannot verify this payment reference.'}</p><label className="mt-4 block text-sm font-semibold">Resolution note<textarea value={notes[task.task_id] || ''} onChange={e=>setNotes(prev=>({...prev,[task.task_id]:e.target.value}))} rows={2} maxLength={500} className="mt-1 w-full rounded-lg border border-slate-200 p-3 font-normal" placeholder="Record the verification performed or why the task is being dismissed"/></label>{(task.task_status==='pending'||task.task_status==='failed')&&<div className="mt-4 flex flex-wrap gap-2"><button disabled={!!busy} onClick={()=>void resolve(task,'reconcile')} className="flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><ShieldCheck size={16}/>{busy===task.task_id?'Working…':'Verify with provider'}</button><button disabled={!!busy} onClick={()=>void resolve(task,'dismiss')} className="flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-bold disabled:opacity-50"><XCircle size={16}/>Dismiss without credit</button></div>}</article>)}</div>}</div></>;
}
