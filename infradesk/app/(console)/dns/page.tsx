"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type RecordItem = { name: string; value: string; ttl: number };
type RecordForm = RecordItem | null | undefined;

function fullHostname(record: RecordItem, domain: string) {
  return record.name === "@" ? domain : `${record.name}.${domain}`;
}

export default function DnsPage() {
  const [domains, setDomains] = useState<string[]>([]);
  const [selectedDomain, setSelectedDomain] = useState("");
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [form, setForm] = useState<RecordForm>(undefined);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadingDomains, setLoadingDomains] = useState(true);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [busy, setBusy] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<RecordItem | null>(null);
  const selectedLabel = useMemo(() => selectedDomain || "Select a domain", [selectedDomain]);

  async function loadDomains(keepSelection = true) {
    setLoadingDomains(true); setError("");
    try {
      const response = await fetch("/api/dns/domains", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Unable to load GoDaddy domains.");
      const nextDomains = body.data as string[];
      setDomains(nextDomains);
      setSelectedDomain((current) => keepSelection && nextDomains.includes(current) ? current : (nextDomains[0] ?? ""));
      if (!nextDomains.length) setRecords([]);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to load GoDaddy domains."); }
    finally { setLoadingDomains(false); }
  }

  async function loadRecords(domain = selectedDomain) {
    if (!domain) return;
    setLoadingRecords(true); setError("");
    try {
      const response = await fetch(`/api/dns/records?domain=${encodeURIComponent(domain)}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Unable to load DNS records.");
      setRecords((body.data as RecordItem[]).sort((a, b) => a.name.localeCompare(b.name)));
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to load DNS records."); }
    finally { setLoadingRecords(false); }
  }

  useEffect(() => { void loadDomains(false); }, []);
  useEffect(() => { if (selectedDomain) void loadRecords(selectedDomain); }, [selectedDomain]);

  async function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedDomain) return;
    const values = new FormData(event.currentTarget);
    const name = String(values.get("name") ?? "").trim().toLowerCase();
    const value = String(values.get("value") ?? "").trim();
    const ttl = Number(values.get("ttl") ?? 600);
    setBusy("save"); setError(""); setNotice("");
    try {
      const response = await fetch("/api/dns/records", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domain: selectedDomain, name, value, ttl }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Unable to save DNS record.");
      setForm(undefined); setNotice(`${body.updated ? "Updated" : "Created"} ${name}.${selectedDomain}`);
      await loadRecords();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to save DNS record."); }
    finally { setBusy(""); }
  }

  async function removeRecord(record: RecordItem) {
    if (!selectedDomain) return;
    if (!deleteTarget) { setDeleteTarget(record); return; }
    setBusy(record.name); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/dns/records?domain=${encodeURIComponent(selectedDomain)}&name=${encodeURIComponent(record.name)}`, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Unable to delete DNS record.");
      setNotice(`Deleted ${fullHostname(record, selectedDomain)}`); await loadRecords();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to delete DNS record."); }
    finally { setBusy(""); setDeleteTarget(null); }
  }

  return <div className="mx-auto max-w-7xl">
    <div className="flex flex-wrap items-end justify-between gap-5"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-cyan-300">Domain infrastructure</p><h1 className="mt-3 text-3xl font-semibold tracking-tight text-white group-data-[theme=light]:text-slate-950">DNS management</h1><p className="mt-2 max-w-xl text-sm leading-6 text-slate-400 group-data-[theme=light]:text-slate-500">Create and manage GoDaddy A records without leaving InfraDesk.</p></div><button onClick={() => { setForm(null); setNotice(""); }} disabled={!selectedDomain} className="h-11 rounded-xl bg-cyan-400 px-5 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-400/15 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40">+ Add subdomain</button></div>
    {(error || notice) && <div className={`mt-6 flex items-start justify-between gap-4 rounded-xl border px-4 py-3 text-sm ${error ? "border-rose-400/20 bg-rose-400/10 text-rose-300" : "border-emerald-400/20 bg-emerald-400/10 text-emerald-300"}`}><span>{error || notice}</span>{notice && <button onClick={() => setNotice("")} aria-label="Dismiss message" className="text-lg leading-none opacity-70 transition hover:opacity-100">×</button>}</div>}
    <section className="mt-7 overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 shadow-2xl shadow-slate-950/10 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-5 sm:px-6 group-data-[theme=light]:border-slate-200"><div className="flex min-w-0 items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-cyan-400/10 text-lg text-cyan-300 group-data-[theme=light]:bg-cyan-50 group-data-[theme=light]:text-cyan-700">⌁</span><div><p className="font-semibold text-white group-data-[theme=light]:text-slate-950">GoDaddy domains</p><p className="mt-1 text-xs text-slate-500">Connected securely with server-side credentials</p></div></div><button onClick={() => void loadDomains()} disabled={loadingDomains} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-cyan-300/30 hover:bg-cyan-400/5 hover:text-cyan-200 disabled:cursor-wait disabled:opacity-50 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:text-slate-600">{loadingDomains ? "Refreshing…" : "Refresh domains"}</button></div><div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end"><label className="block"><span className="text-xs font-semibold uppercase tracking-[.14em] text-slate-500">Selected domain</span><select value={selectedDomain} onChange={(event) => { setNotice(""); setSelectedDomain(event.target.value); }} disabled={loadingDomains || !domains.length} className="mt-2 h-12 w-full appearance-none rounded-xl border border-white/10 bg-slate-950 px-4 text-sm font-medium text-white outline-none transition focus:border-cyan-300 focus:ring-4 focus:ring-cyan-400/10 disabled:cursor-not-allowed disabled:opacity-50 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-slate-50 group-data-[theme=light]:text-slate-900"><option value="">{loadingDomains ? "Loading domains…" : "No connected domains"}</option>{domains.map((domain) => <option key={domain} value={domain}>{domain}</option>)}</select></label><div className="rounded-xl border border-cyan-400/15 bg-cyan-400/5 px-4 py-3 text-xs leading-5 text-slate-400 group-data-[theme=light]:border-cyan-100 group-data-[theme=light]:bg-cyan-50"><span className="font-semibold text-cyan-300 group-data-[theme=light]:text-cyan-700">A record only</span><br />Maps a subdomain to an IPv4 server address.</div></div></section>
    <section className="mt-6 overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-5 sm:px-6 group-data-[theme=light]:border-slate-200"><div><h2 className="font-semibold text-white group-data-[theme=light]:text-slate-950">A records <span className="ml-2 rounded-md bg-white/5 px-2 py-1 text-xs font-medium text-slate-400 group-data-[theme=light]:bg-slate-100">{records.length}</span></h2><p className="mt-1 text-sm text-slate-500">{selectedLabel}</p></div><button onClick={() => void loadRecords()} disabled={!selectedDomain || loadingRecords} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:text-slate-600">{loadingRecords ? "Syncing…" : "Sync records"}</button></div>{!selectedDomain ? <div className="px-6 py-16 text-center text-sm text-slate-500">Select a GoDaddy domain to view its A records.</div> : loadingRecords ? <div className="px-6 py-16 text-center text-sm text-slate-500">Loading records from GoDaddy…</div> : !records.length ? <div className="px-6 py-16 text-center"><p className="font-medium text-slate-300 group-data-[theme=light]:text-slate-700">No A records found</p><p className="mt-2 text-sm text-slate-500">Add your first subdomain to point it at a server IP.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left"><thead className="border-b border-white/10 bg-slate-950/30 text-[11px] font-semibold uppercase tracking-[.14em] text-slate-500 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-slate-50"><tr><th className="px-6 py-4">Subdomain</th><th className="py-4">IPv4 address</th><th className="py-4">TTL</th><th className="px-6 py-4 text-right">Actions</th></tr></thead><tbody>{records.map((record) => <tr key={`${record.name}-${record.value}`} className="border-b border-white/5 last:border-0 group-data-[theme=light]:border-slate-100"><td className="px-6 py-4"><p className="font-medium text-slate-200 group-data-[theme=light]:text-slate-800">{fullHostname(record, selectedDomain)}</p><p className="mt-1 font-mono text-xs text-slate-500">A</p></td><td className="py-4 font-mono text-sm text-cyan-200 group-data-[theme=light]:text-cyan-700">{record.value}</td><td className="py-4 text-sm text-slate-400">{record.ttl}s</td><td className="px-6 py-4 text-right"><div className="inline-flex items-center gap-2"><button onClick={() => { setForm(record); setNotice(""); }} disabled={record.name === "@"} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:text-slate-600">Edit</button><button onClick={() => void removeRecord(record)} disabled={record.name === "@" || busy === record.name} className="rounded-lg px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-400/10 disabled:cursor-not-allowed disabled:opacity-40">{busy === record.name ? "Deleting…" : "Delete"}</button></div></td></tr>)}</tbody></table></div>}</section>
    {form !== undefined && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/75 p-5 backdrop-blur-sm"><form onSubmit={saveRecord} className="w-full max-w-lg rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl shadow-black/40 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-cyan-300">DNS record</p><h2 className="mt-2 text-xl font-semibold text-white group-data-[theme=light]:text-slate-950">{form ? "Edit subdomain" : "Create subdomain"}</h2><p className="mt-2 text-sm text-slate-400">{selectedDomain}</p></div><button type="button" onClick={() => setForm(undefined)} aria-label="Close DNS form" className="grid h-8 w-8 place-items-center rounded-lg text-xl text-slate-500 transition hover:bg-white/5 hover:text-white group-data-[theme=light]:hover:bg-slate-100 group-data-[theme=light]:hover:text-slate-950">×</button></div><div className="mt-6 space-y-4"><label className="block text-sm font-medium text-slate-300 group-data-[theme=light]:text-slate-700">Subdomain<input name="name" required defaultValue={form?.name} readOnly={Boolean(form)} placeholder="e.g. api" autoComplete="off" className="mt-2 h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-300 focus:ring-4 focus:ring-cyan-400/10 read-only:cursor-not-allowed read-only:opacity-75 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-slate-50 group-data-[theme=light]:text-slate-900" /><span className="mt-1.5 block text-xs text-slate-500">Creates <span className="font-mono text-slate-400">name.{selectedDomain}</span></span></label><label className="block text-sm font-medium text-slate-300 group-data-[theme=light]:text-slate-700">Server IPv4 address<input name="value" required defaultValue={form?.value} placeholder="e.g. 203.0.113.10" inputMode="decimal" autoComplete="off" className="mt-2 h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 font-mono text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-300 focus:ring-4 focus:ring-cyan-400/10 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-slate-50 group-data-[theme=light]:text-slate-900" /></label><label className="block text-sm font-medium text-slate-300 group-data-[theme=light]:text-slate-700">TTL<select name="ttl" defaultValue={String(form?.ttl ?? 600)} className="mt-2 h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-white outline-none transition focus:border-cyan-300 focus:ring-4 focus:ring-cyan-400/10 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-slate-50 group-data-[theme=light]:text-slate-900"><option value="600">10 minutes (600 seconds)</option><option value="1800">30 minutes (1800 seconds)</option><option value="3600">1 hour (3600 seconds)</option><option value="86400">24 hours (86400 seconds)</option></select></label></div><div className="mt-7 flex justify-end gap-3"><button type="button" onClick={() => setForm(undefined)} className="rounded-lg px-4 py-2.5 text-sm font-medium text-slate-400 transition hover:bg-white/5 hover:text-white group-data-[theme=light]:hover:bg-slate-100 group-data-[theme=light]:hover:text-slate-950">Cancel</button><button disabled={busy === "save"} className="rounded-lg bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-400/15 transition hover:bg-cyan-300 disabled:cursor-wait disabled:opacity-60">{busy === "save" ? "Saving…" : form ? "Save changes" : "Create record"}</button></div></form></div>}
    {deleteTarget && <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/75 p-5 backdrop-blur-sm"><div role="alertdialog" aria-modal="true" className="w-full max-w-md rounded-xl border border-rose-400/25 bg-slate-900 p-6 shadow-2xl"><p className="text-xs font-semibold uppercase tracking-[.14em] text-rose-300">Delete DNS record</p><h2 className="mt-2 text-lg font-semibold text-white">Delete {fullHostname(deleteTarget, selectedDomain)}?</h2><p className="mt-2 text-sm leading-6 text-slate-400">This removes the A record from GoDaddy and cannot be undone.</p><div className="mt-6 flex justify-end gap-3"><button onClick={() => setDeleteTarget(null)} className="px-4 py-2 text-sm text-slate-400">Cancel</button><button onClick={() => void removeRecord(deleteTarget)} className="rounded-md bg-rose-500 px-4 py-2 text-sm font-semibold text-white">Delete record</button></div></div></div>}
  </div>;
}
