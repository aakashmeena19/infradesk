"use client";

import { useEffect, useState } from "react";

type Workspace = { id: string; name: string; createdAt: string; expiresAt: string; lastUsedAt: string | null } | null;
type WorkspaceFileMap = Record<string, string>;

type Writable = { write(contents: string): Promise<void>; close(): Promise<void> };
type FileHandle = { createWritable(): Promise<Writable> };
type DirectoryHandle = { name: string; getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandle>; getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandle> };
type PickerWindow = Window & { showDirectoryPicker?: (options?: { mode?: "read" | "readwrite" }) => Promise<DirectoryHandle> };

function formatDate(value: string | null) {
  return value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "Not used yet";
}

async function writeWorkspace(directory: DirectoryHandle, files: WorkspaceFileMap) {
  for (const [path, content] of Object.entries(files)) {
    const parts = path.split("/");
    const fileName = parts.pop();
    if (!fileName) continue;
    let target = directory;
    for (const folder of parts) target = await target.getDirectoryHandle(folder, { create: true });
    const file = await target.getFileHandle(fileName, { create: true });
    const writable = await file.createWritable();
    await writable.write(content);
    await writable.close();
  }
}

export function AgentWorkspacePage() {
  const [workspace, setWorkspace] = useState<Workspace>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<"create" | "revoke" | null>(null);

  const load = async () => {
    const response = await fetch("/api/agent-workspace", { cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error ?? "Unable to load workspace status.");
    setWorkspace(body.data.workspace ?? null);
  };

  useEffect(() => { void load().catch((caught) => setError(caught instanceof Error ? caught.message : "Unable to load workspace status.")).finally(() => setLoading(false)); }, []);

  const create = async () => {
    setConfirm(null);
    setError(""); setNotice("");
    const picker = (window as PickerWindow).showDirectoryPicker;
    if (!picker) { setError("Saving directly to a folder requires Chrome or Edge on desktop."); return; }
    setBusy(true);
    try {
      const parent = await picker({ mode: "readwrite" });
      const directory = await parent.getDirectoryHandle("infradesk-agent-workspace", { create: true });
      const response = await fetch("/api/agent-workspace", { method: "POST" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Unable to create workspace credential.");
      try {
        await writeWorkspace(directory, body.data.files as WorkspaceFileMap);
      } catch (writeError) {
        await fetch("/api/agent-workspace", { method: "DELETE" }).catch(() => {});
        throw new Error(writeError instanceof Error ? `The credential was revoked because files could not be saved: ${writeError.message}` : "The credential was revoked because files could not be saved.");
      }
      setWorkspace({ id: body.data.id, name: "Codex workspace", createdAt: new Date().toISOString(), expiresAt: body.data.expiresAt, lastUsedAt: null });
      setNotice(`Saved securely in the selected folder as ${directory.name}. Open that folder in your local agent.`);
    } catch (caught) {
      if ((caught as DOMException)?.name !== "AbortError") setError(caught instanceof Error ? caught.message : "Unable to save the agent workspace.");
    } finally { setBusy(false); }
  };

  const revoke = async () => {
    setConfirm(null); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/agent-workspace", { method: "DELETE" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Unable to revoke workspace.");
      setWorkspace(null); setNotice("Agent workspace revoked. Any saved local credential can no longer access InfraDesk.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to revoke workspace."); }
    finally { setBusy(false); }
  };

  return <div className="mx-auto max-w-5xl">
    <p className="text-xs font-semibold uppercase tracking-[.18em] text-cyan-300">Automation access</p>
    <div className="mt-3 flex flex-wrap items-end justify-between gap-5"><div><h1 className="text-3xl font-semibold tracking-tight text-white group-data-[theme=light]:text-slate-950">Agent workspace</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Create a local workspace for Codex or another trusted coding agent. It uses your live InfraDesk role and leaves an audit trail for every action.</p></div><button disabled={busy} onClick={() => setConfirm("create")} className="h-10 rounded-md bg-emerald-500 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-60">{busy ? "Saving workspace…" : workspace ? "Replace workspace" : "Save agent workspace"}</button></div>
    {error && <div role="alert" className="mt-6 rounded-md border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">{error}</div>}
    {notice && <div role="status" className="mt-6 rounded-md border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{notice}</div>}
    <section className="mt-7 overflow-hidden rounded-lg border border-white/10 bg-slate-900/70 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><div className="border-b border-white/10 px-5 py-4 group-data-[theme=light]:border-slate-200"><h2 className="font-semibold text-white group-data-[theme=light]:text-slate-950">Credential status</h2><p className="mt-1 text-sm text-slate-500">Only the token hash is stored in InfraDesk. The raw token is written once to your selected folder.</p></div>{loading ? <p className="px-5 py-10 text-sm text-slate-500">Loading workspace status…</p> : workspace ? <div className="p-5"><div className="grid gap-5 sm:grid-cols-3"><div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Workspace</p><p className="mt-1 text-sm font-semibold text-white group-data-[theme=light]:text-slate-950">{workspace.name}</p></div><div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Expires</p><p className="mt-1 text-sm font-medium text-white group-data-[theme=light]:text-slate-950">{formatDate(workspace.expiresAt)}</p></div><div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Last used</p><p className="mt-1 text-sm font-medium text-white group-data-[theme=light]:text-slate-950">{formatDate(workspace.lastUsedAt)}</p></div></div><div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 group-data-[theme=light]:border-slate-200"><p className="text-xs text-slate-500">Replacing it revokes this token first. Role, permission and account-status changes apply immediately.</p><button disabled={busy} onClick={() => setConfirm("revoke")} className="rounded-md border border-rose-400/40 px-3 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-400/10 disabled:opacity-50">Revoke workspace</button></div></div> : <div className="p-5"><p className="text-sm font-medium text-white group-data-[theme=light]:text-slate-950">No active agent workspace</p><p className="mt-1 text-sm text-slate-500">Save one into a directory on this computer, then open it in your coding agent.</p></div>}</section>
    <section className="mt-5 rounded-lg border border-white/10 bg-slate-900/40 p-5 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><h2 className="font-semibold text-white group-data-[theme=light]:text-slate-950">How it works</h2><ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-400"><li>Choose a folder in Chrome or Edge. InfraDesk saves an <code className="rounded bg-white/10 px-1.5 py-0.5 text-cyan-200">infradesk-agent-workspace</code> folder with the credential and API documentation.</li><li>Open that folder in Codex and ask it to read <code className="rounded bg-white/10 px-1.5 py-0.5 text-cyan-200">README.md</code> and <code className="rounded bg-white/10 px-1.5 py-0.5 text-cyan-200">TOOLS.md</code>.</li><li>Every request is checked against your current role. Disable this account, remove a permission, revoke, or replace this workspace to stop access immediately.</li></ol></section>
    {confirm && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-5 backdrop-blur-sm"><div role="dialog" aria-modal="true" className="w-full max-w-md rounded-lg border border-white/10 bg-slate-900 p-6 shadow-2xl group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><h2 className="text-lg font-semibold text-white group-data-[theme=light]:text-slate-950">{confirm === "create" ? workspace ? "Replace agent workspace?" : "Save agent workspace?" : "Revoke agent workspace?"}</h2><p className="mt-2 text-sm leading-6 text-slate-400">{confirm === "create" ? "A browser folder picker will open next. Saving a new workspace revokes any previous workspace credential for your account." : "The local files will remain on disk, but their credential will stop working immediately."}</p><div className="mt-6 flex justify-end gap-3"><button onClick={() => setConfirm(null)} className="px-3 py-2 text-sm font-medium text-slate-400">Cancel</button><button onClick={() => void (confirm === "create" ? create() : revoke())} className={`rounded-md px-4 py-2 text-sm font-semibold ${confirm === "revoke" ? "bg-rose-500 text-white hover:bg-rose-600" : "bg-emerald-500 text-white hover:bg-emerald-600"}`}>{confirm === "create" ? "Choose folder" : "Revoke access"}</button></div></div></div>}
  </div>;
}
