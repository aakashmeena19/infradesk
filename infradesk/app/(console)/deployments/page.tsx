"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";

type DomainStatus = "NOT_DEPLOYED" | "DEPLOYING" | "LIVE" | "FAILED";
type SslStatus = "NOT_CONFIGURED" | "ISSUING" | "ACTIVE" | "FAILED";
type Project = { id: string; name: string; runtime: "NEXTJS" | "NODE" | "VITE" | "REACT" | "PHP" | "PYTHON" | "OTHER"; port: number | null; domain: string | null; domainStatus: DomainStatus; sslStatus: SslStatus };
const domainStyle: Record<DomainStatus, string> = { NOT_DEPLOYED: "bg-slate-400/10 text-slate-400", DEPLOYING: "bg-amber-400/10 text-amber-300", LIVE: "bg-emerald-400/10 text-emerald-300", FAILED: "bg-rose-400/10 text-rose-300" };
const sslStyle: Record<SslStatus, string> = { NOT_CONFIGURED: "bg-slate-400/10 text-slate-400", ISSUING: "bg-amber-400/10 text-amber-300", ACTIVE: "bg-emerald-400/10 text-emerald-300", FAILED: "bg-rose-400/10 text-rose-300" };
const isStatic = (runtime: Project["runtime"]) => runtime === "VITE" || runtime === "REACT";

export default function DeploymentsPage() {
  const socket = useRef<Socket | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState<"save" | "domain" | "ssl" | null>(null);
  const [output, setOutput] = useState("");
  const [message, setMessage] = useState("Loading applications…");
  const selected = projects.find((project) => project.id === selectedId) ?? null;
  const domainProjects = projects.filter((project) => Boolean(project.domain));

  async function load() {
    const response = await fetch("/api/projects", { cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return setMessage(body.error ?? "Unable to load applications.");
    const data = body.data as Project[];
    setProjects(data);
    const nextSelected = data.find((project) => project.id === selectedId) ?? data[0];
    setSelectedId(nextSelected?.id ?? "");
    setDomain(nextSelected?.domain ?? "");
    setMessage("");
  }

  useEffect(() => {
    void load();
    const connection = io({ path: "/socket.io", transports: ["websocket"] }); socket.current = connection;
    connection.on("connect_error", () => setMessage("Live deployment connection unavailable."));
    connection.on("domain:started", () => { setBusy("domain"); setOutput(""); setMessage("Writing and validating Nginx configuration…"); });
    connection.on("domain:output", (event: { text?: string }) => { if (typeof event?.text === "string") setOutput((current) => `${current}${event.text}`.slice(-250000)); });
    connection.on("domain:result", (event: { ok?: boolean; error?: string; output?: string }) => { setBusy(null); if (typeof event.output === "string") setOutput(event.output); setMessage(event.ok ? "Nginx route published." : event.error ?? "Nginx publishing failed."); void load(); });
    connection.on("ssl:started", () => { setBusy("ssl"); setOutput(""); setMessage("Certbot is validating the domain and issuing HTTPS…"); });
    connection.on("ssl:output", (event: { text?: string }) => { if (typeof event?.text === "string") setOutput((current) => `${current}${event.text}`.slice(-250000)); });
    connection.on("ssl:result", (event: { ok?: boolean; error?: string; output?: string }) => { setBusy(null); if (typeof event.output === "string") setOutput(event.output); setMessage(event.ok ? "HTTPS certificate is active." : event.error ?? "SSL issuance failed."); void load(); });
    return () => { connection.close(); };
  }, []);

  function selectProject(id: string) { const project = projects.find((item) => item.id === id); setSelectedId(id); setDomain(project?.domain ?? ""); setMessage(""); }
  async function saveDomain(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (!selected) return; setBusy("save"); setMessage("Saving domain configuration…"); const response = await fetch(`/api/projects/${selected.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ domain: domain.trim() || null }) }); const body = await response.json().catch(() => ({})); setBusy(null); if (!response.ok) return setMessage(body.error ?? "Unable to save domain."); setMessage(domain.trim() ? "Domain saved. Publish Nginx when its DNS A record points to this server." : "Domain configuration removed."); await load(); }
  function publish(projectId: string) { if (!socket.current?.connected) return setMessage("Live deployment connection unavailable."); setBusy("domain"); setOutput(""); socket.current.emit("domain:deploy", projectId); }
  function issueSsl(projectId: string) { if (!socket.current?.connected) return setMessage("Live deployment connection unavailable."); setBusy("ssl"); setOutput(""); socket.current.emit("ssl:issue", projectId); }

  return <main className="mx-auto max-w-7xl"><div className="flex flex-wrap items-end justify-between gap-5"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-cyan-300">Nginx & certificates</p><h1 className="mt-2 text-2xl font-semibold text-white group-data-[theme=light]:text-slate-950">Domain deployments</h1><p className="mt-1 text-sm text-slate-400">Connect an application to a domain, then publish its Nginx route and HTTPS certificate.</p></div><button onClick={() => void load()} className="h-10 cursor-pointer rounded-lg border border-white/10 px-4 text-sm font-semibold text-slate-300 transition hover:bg-white/5 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:text-slate-700">Refresh</button></div><div className="mt-5 rounded-xl border border-cyan-400/15 bg-cyan-400/5 px-4 py-3 text-sm text-cyan-100 group-data-[theme=light]:bg-cyan-50 group-data-[theme=light]:text-cyan-800"><span className="font-semibold">Required order:</span> Create a DNS A record → save its domain here → publish Nginx → issue SSL. Port 80 must be reachable for Certbot.</div>{message && <p className="mt-3 text-sm text-slate-500">{message}</p>}
    <section className="mt-5 rounded-xl border border-white/10 bg-slate-900/70 p-5 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><div><h2 className="font-semibold text-white group-data-[theme=light]:text-slate-950">Connect application domain</h2><p className="mt-1 text-sm text-slate-500">Choose the app, enter its domain or subdomain, and InfraDesk maps it to the correct target automatically.</p></div>{projects.length === 0 ? <p className="mt-5 text-sm text-slate-500">Create an app from Projects first.</p> : <form onSubmit={saveDomain} className="mt-5 grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end"><label className="block text-sm font-medium text-slate-300 group-data-[theme=light]:text-slate-700">Application<select value={selectedId} onChange={(event) => selectProject(event.target.value)} className="mt-2 h-10 w-full rounded-md border border-white/10 bg-slate-950 px-3 text-sm text-white outline-none focus:border-cyan-400 group-data-[theme=light]:border-slate-300 group-data-[theme=light]:bg-white group-data-[theme=light]:text-slate-950">{projects.map((project) => <option key={project.id} value={project.id}>{project.name} — {isStatic(project.runtime) ? "static site" : `port ${project.port}`}</option>)}</select></label><label className="block text-sm font-medium text-slate-300 group-data-[theme=light]:text-slate-700">Domain or subdomain<input required value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="e.g. app.example.com" className="mt-2 h-10 w-full rounded-md border border-white/10 bg-slate-950 px-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-400 group-data-[theme=light]:border-slate-300 group-data-[theme=light]:bg-white group-data-[theme=light]:text-slate-950" /></label><button disabled={busy !== null} className="h-10 cursor-pointer rounded-md bg-cyan-400 px-4 text-sm font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-60">{busy === "save" ? "Saving…" : "Save domain"}</button></form>} {selected && <p className="mt-4 rounded-md bg-slate-950/50 px-3 py-2 font-mono text-xs text-slate-400 group-data-[theme=light]:bg-slate-50">Nginx target: {isStatic(selected.runtime) ? `static build for ${selected.name}` : `127.0.0.1:${selected.port}`}</p>}</section>
    <section className="mt-5 overflow-hidden rounded-xl border border-white/10 bg-slate-900/70 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><div className="border-b border-white/10 px-5 py-4 group-data-[theme=light]:border-slate-200"><h2 className="font-semibold text-white group-data-[theme=light]:text-slate-950">Configured domains</h2><p className="mt-1 text-sm text-slate-500">Publish HTTP routing first, then issue HTTPS.</p></div>{domainProjects.length === 0 ? <div className="px-6 py-12 text-center text-sm text-slate-500">No application domain is configured yet.</div> : <div className="overflow-x-auto"><table className="w-full min-w-[880px] text-left"><thead><tr><th className="px-5 py-3">Domain</th><th>Target</th><th>Nginx</th><th>SSL</th><th className="px-5"></th></tr></thead><tbody>{domainProjects.map((project) => <tr key={project.id}><td className="px-5 py-4"><p className="font-mono text-sm text-cyan-200 group-data-[theme=light]:text-cyan-700">{project.domain}</p><p className="mt-1 text-xs text-slate-500">{project.name}</p></td><td className="font-mono text-sm text-slate-400">{isStatic(project.runtime) ? "static build" : `127.0.0.1:${project.port}`}</td><td><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${domainStyle[project.domainStatus]}`}>{project.domainStatus === "NOT_DEPLOYED" ? "Not published" : project.domainStatus.toLowerCase()}</span></td><td><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${sslStyle[project.sslStatus]}`}>{project.sslStatus === "NOT_CONFIGURED" ? "Not issued" : project.sslStatus.toLowerCase()}</span></td><td className="px-5"><div className="flex gap-2"><button disabled={busy !== null} onClick={() => publish(project.id)} className="cursor-pointer rounded-md bg-cyan-400 px-3 py-2 text-xs font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-60">{busy === "domain" ? "Publishing…" : project.domainStatus === "LIVE" ? "Reload Nginx" : "Publish"}</button><button disabled={busy !== null || project.domainStatus !== "LIVE"} onClick={() => issueSsl(project.id)} className="cursor-pointer rounded-md border border-emerald-400/30 px-3 py-2 text-xs font-semibold text-emerald-300 disabled:cursor-not-allowed disabled:opacity-40">{busy === "ssl" ? "Issuing…" : project.sslStatus === "ACTIVE" ? "Renew SSL" : "Issue SSL"}</button></div></td></tr>)}</tbody></table></div>}</section>{(output || busy === "domain" || busy === "ssl") && <section className="mt-5 overflow-hidden rounded-xl border border-white/10 bg-slate-950"><div className="border-b border-white/10 px-5 py-3"><h2 className="font-semibold text-white">Live Nginx output</h2></div><pre className="max-h-96 min-h-44 overflow-auto whitespace-pre-wrap break-words p-5 font-mono text-xs leading-6 text-slate-200">{output || "Waiting for server agent output…"}</pre></section>}</main>;
}
