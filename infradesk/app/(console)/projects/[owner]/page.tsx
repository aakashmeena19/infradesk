"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

type Repository = { id: string; repositorySlug: string; repositoryUrl: string; branch: string; applications: unknown[] };

export default function OwnerRepositoriesPage() {
  const { owner } = useParams<{ owner: string }>();
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [message, setMessage] = useState("Loading repositories…");
  useEffect(() => { let active = true; void fetch(`/api/repositories?owner=${encodeURIComponent(owner)}`, { cache: "no-store" }).then(async (response) => { const body = await response.json().catch(() => ({})); if (!active) return; if (!response.ok) return setMessage(body.error ?? "Unable to load repositories."); setRepositories(body.data); setMessage(""); }).catch(() => active && setMessage("Unable to load repositories.")); return () => { active = false; }; }, [owner]);
  return <main className="mx-auto max-w-6xl"><Link href="/projects" className="text-sm text-cyan-300">← GitHub accounts</Link><div className="mt-4"><p className="text-xs font-semibold uppercase tracking-[.16em] text-cyan-300">GitHub account</p><h1 className="mt-2 font-mono text-2xl font-semibold text-white">{owner}</h1><p className="mt-1 text-sm text-slate-400">Repositories cloned from this account.</p></div><section className="mt-5 overflow-hidden rounded-xl border border-white/10 bg-slate-900/70"><div className="border-b border-white/10 px-5 py-4"><h2 className="font-semibold text-white">Repositories</h2></div>{message ? <p className="px-5 py-12 text-center text-sm text-slate-500">{message}</p> : <div className="divide-y divide-white/10">{repositories.map((repository) => <Link key={repository.id} href={`/projects/${owner}/${repository.repositorySlug}`} className="flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-white/5"><div><p className="font-mono text-sm font-semibold text-cyan-200">{repository.repositorySlug}</p><p className="mt-1 text-xs text-slate-500">{repository.branch} · {repository.applications.length} deployment{repository.applications.length === 1 ? "" : "s"}</p></div><span className="text-slate-500">›</span></Link>)}</div>}</section></main>;
}
