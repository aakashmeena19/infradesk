"use client";

import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";

type Notice = { tone: "error" | "success" | "info"; text: string } | null;

export function RepositoryFileEditor({ repositoryId, filePath, onClose }: { repositoryId: string; filePath: string; onClose: () => void }) {
  const socket = useRef<Socket | null>(null);
  const contentRef = useRef("");
  const [content, setContent] = useState("");
  const [original, setOriginal] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const dirty = content !== original;

  useEffect(() => {
    setLoading(true); setSaving(false); setNotice(null); setContent(""); setOriginal(""); contentRef.current = "";
    const connection = io({ path: "/socket.io", transports: ["websocket"] });
    socket.current = connection;
    let readTimeout: ReturnType<typeof setTimeout> | null = null;
    const read = () => {
      connection.emit("repository:file-read", { repositoryId, filePath });
      readTimeout = setTimeout(() => { setLoading(false); setNotice({ tone: "error", text: "File server did not respond. Restart the panel and server agent, then reopen this file." }); }, 15_000);
    };
    connection.on("connect", read);
    connection.on("connect_error", () => { setLoading(false); setNotice({ tone: "error", text: "Live server connection is unavailable." }); });
    connection.on("repository:file-result", (event: { ok?: boolean; filePath?: string; content?: string; error?: string }) => {
      if (event.filePath && event.filePath !== filePath) return;
      if (readTimeout) clearTimeout(readTimeout);
      setLoading(false);
      if (!event.ok) return setNotice({ tone: "error", text: event.error ?? "Unable to open file." });
      const next = event.content ?? "";
      contentRef.current = next; setContent(next); setOriginal(next); setNotice(null);
    });
    connection.on("repository:file-save-result", (event: { ok?: boolean; filePath?: string; error?: string }) => {
      if (event.filePath && event.filePath !== filePath) return;
      setSaving(false);
      if (!event.ok) return setNotice({ tone: "error", text: event.error ?? "Unable to save file." });
      setOriginal(contentRef.current);
      setNotice({ tone: "success", text: "Saved directly on the server. Redeploy to apply the change." });
    });
    return () => { if (readTimeout) clearTimeout(readTimeout); connection.close(); };
  }, [repositoryId, filePath]);

  function save() {
    if (!dirty || !socket.current?.connected) return;
    setSaving(true); setNotice({ tone: "info", text: "Saving on server…" });
    socket.current.emit("repository:file-save", { repositoryId, filePath, content });
  }

  return <section className="mt-5 overflow-hidden rounded-xl border border-white/10 bg-slate-950/80 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3 group-data-[theme=light]:border-slate-200"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[.14em] text-cyan-300">Server file editor</p><h2 className="mt-1 truncate font-mono text-sm font-semibold text-white group-data-[theme=light]:text-slate-950">{filePath}</h2></div><div className="flex gap-2"><button type="button" onClick={onClose} className="cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold text-slate-400 hover:text-white">Close</button><button type="button" onClick={save} disabled={!dirty || loading || saving} className="cursor-pointer rounded-lg bg-cyan-400 px-3 py-2 text-xs font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Saving…" : dirty ? "Save file" : "Saved"}</button></div></div>
    {notice && <p className={`border-b px-5 py-2 text-xs ${notice.tone === "error" ? "border-rose-400/20 bg-rose-400/10 text-rose-200" : notice.tone === "success" ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-200" : "border-cyan-400/20 bg-cyan-400/10 text-cyan-100"}`}>{notice.text}</p>}
    <textarea value={content} onChange={(event) => { contentRef.current = event.target.value; setContent(event.target.value); }} disabled={loading || saving} spellCheck={false} className="h-[430px] w-full resize-y bg-slate-950 p-5 font-mono text-xs leading-6 text-slate-100 outline-none placeholder:text-slate-600 disabled:opacity-60 group-data-[theme=light]:bg-slate-50 group-data-[theme=light]:text-slate-900" placeholder={loading ? "Opening file from server…" : ""} />
    <p className="border-t border-amber-400/15 bg-amber-400/5 px-5 py-2 text-xs text-amber-200">Saved edits change the server clone only. A later redeploy resets the folder to the selected Git branch unless those edits are committed and pushed.</p>
  </section>;
}
