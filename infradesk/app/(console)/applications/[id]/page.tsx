"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { AppTerminal } from "@/components/projects/AppTerminal";
import { EnvironmentEditor } from "@/components/projects/EnvironmentEditor";

type Project = { id: string; name: string; runtime: string; port: number | null; repositoryPath: string; repositoryUrl: string; branch: string; lastDeployedAt: string | null; deployments: { output: string }[] };

export default function ApplicationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const socket = useRef<Socket | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [message, setMessage] = useState("Loading application…");
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState("");
  async function load() { const response = await fetch(`/api/projects/${id}`, { cache: "no-store" }); const body = await response.json().catch(() => ({})); if (!response.ok) return setMessage(body.error ?? "Unable to load application."); setProject(body.data); setOutput(body.data.deployments?.[0]?.output ?? ""); setMessage(""); }
  useEffect(() => { void load(); const connection = io({ path: "/socket.io", transports: ["websocket"] }); socket.current = connection; connection.on("connect_error", () => setMessage("Live deployment connection unavailable.")); connection.on("project:started", () => { setBusy(true); setOutput(""); setMessage("Deploying application on the server…"); }); connection.on("project:output", (event: { text?: string }) => { if (typeof event?.text === "string") setOutput((current) => `${current}${event.text}`.slice(-250000)); }); connection.on("project:result", (event: { ok?: boolean; error?: string; output?: string }) => { setBusy(false); if (typeof event.output === "string") setOutput(event.output); setMessage(event.ok ? "Deployment completed successfully." : event.error ?? "Deployment failed."); void load(); }); return () => { connection.close(); }; }, [id]);
  function deploy() { if (!socket.current?.connected) return setMessage("Live deployment connection unavailable."); socket.current.emit("project:deploy", id); }
  if (!project) return <main className="mx-auto max-w-6xl"><p className="text-sm text-slate-500">{message}</p></main>;
  return <main className="mx-auto max-w-6xl"><Link href="/applications" className="text-sm text-cyan-300">← All applications</Link><section className="mt-4 rounded-xl border border-white/10 bg-slate-900/70 p-5 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-cyan-300">Application</p><h1 className="mt-2 text-2xl font-semibold text-white group-data-[theme=light]:text-slate-950">{project.name}</h1><p className="mt-2 text-sm text-slate-400">{project.runtime} · {project.repositoryPath} · {project.port ? `localhost:${project.port}` : "static site"}</p><p className="mt-3 truncate font-mono text-xs text-slate-500">{project.repositoryUrl} · {project.branch}</p></div><button disabled={busy} onClick={deploy} className="cursor-pointer rounded-md bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-60">{busy ? "Deploying…" : "Deploy app"}</button></div></section>{message && <p className="mt-4 text-sm text-slate-500">{message}</p>}<section className="mt-5 overflow-hidden rounded-xl border border-white/10 bg-slate-950"><div className="border-b border-white/10 px-5 py-3"><h2 className="font-semibold text-white">Deployment output</h2></div><pre className="max-h-96 min-h-40 overflow-auto whitespace-pre-wrap break-words p-5 font-mono text-xs leading-6 text-slate-200">{output || "Ready — use Deploy app to build and start this application."}</pre></section><AppTerminal projectId={project.id} /><EnvironmentEditor projectId={project.id} /></main>;
}
