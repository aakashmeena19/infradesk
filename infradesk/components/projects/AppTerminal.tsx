"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";

export function AppTerminal({ projectId }: { projectId: string }) {
  const socket = useRef<Socket | null>(null);
  const sessionRef = useRef<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [workingDirectory, setWorkingDirectory] = useState("");
  const [output, setOutput] = useState("");
  const [command, setCommand] = useState("");
  const [state, setState] = useState<"idle" | "opening" | "ready" | "error">("opening");
  const [message, setMessage] = useState("Connecting application terminal…");
  const outputRef = useRef<HTMLPreElement | null>(null);
  const commandRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const connection = io({ path: "/socket.io", transports: ["websocket"] });
    socket.current = connection;
    connection.on("connect", () => {
      sessionRef.current = null;
      setSessionId(null);
      openTerminal();
    });
    connection.on("connect_error", () => {
      setState("error");
      setMessage("Live terminal connection is unavailable.");
    });
    connection.on("app-terminal:opening", (event: { sessionId?: string }) => {
      if (typeof event.sessionId !== "string") return;
      sessionRef.current = event.sessionId;
      setSessionId(event.sessionId);
      setOutput("");
      setState("opening");
      setMessage("Opening terminal on the server…");
    });
    connection.on("app-terminal:ready", (event: { sessionId?: string; workingDirectory?: string }) => {
      if (event.sessionId !== sessionRef.current && sessionRef.current !== null) return;
      if (typeof event.sessionId === "string") { sessionRef.current = event.sessionId; setSessionId(event.sessionId); }
      setWorkingDirectory(event.workingDirectory ?? "");
      setState("ready");
      setMessage("Interactive terminal connected.");
    });
    connection.on("app-terminal:output", (event: { sessionId?: string; content?: string }) => {
      if (event.sessionId !== sessionRef.current || typeof event.content !== "string") return;
      setOutput((current) => `${current}${event.content}`.slice(-250_000));
    });
    connection.on("app-terminal:error", (event: { sessionId?: string; error?: string }) => {
      if (event.sessionId && event.sessionId !== sessionRef.current) return;
      setState("error");
      setMessage(event.error ?? "Application terminal could not be opened.");
    });
    connection.on("app-terminal:closed", (event: { sessionId?: string; reason?: string }) => {
      if (event.sessionId !== sessionRef.current) return;
      setState("idle");
      setMessage(event.reason ?? "Application terminal closed.");
      sessionRef.current = null;
      setSessionId(null);
    });
    return () => {
      if (sessionRef.current) connection.emit("app-terminal:close", sessionRef.current);
      connection.close();
    };
  }, []);

  useEffect(() => {
    const element = outputRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [output]);

  useEffect(() => {
    if (state === "ready") commandRef.current?.focus();
  }, [state]);

  function openTerminal() {
    if (!socket.current?.connected) {
      setState("error");
      setMessage("Live terminal connection is unavailable.");
      return;
    }
    setState("opening");
    setMessage("Requesting a server terminal…");
    socket.current.emit("app-terminal:open", projectId);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const input = command.trim();
    if (!input || !sessionId || state !== "ready") return;
    setOutput((current) => `${current}${current.endsWith("\n") || !current ? "" : "\n"}$ ${input}\n`);
    socket.current?.emit("app-terminal:input", { sessionId, input });
    setCommand("");
  }

  function interrupt() {
    if (sessionId) socket.current?.emit("app-terminal:interrupt", sessionId);
  }

  return <section className="mt-5 overflow-hidden rounded-xl border border-white/10 bg-slate-950/70 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3 group-data-[theme=light]:border-slate-200">
      <div><h2 className="font-semibold text-white group-data-[theme=light]:text-slate-950">App terminal</h2><p className="mt-1 text-xs text-slate-400">{message}</p></div>
      <div className="flex items-center gap-2">
        {state === "ready" && <button type="button" onClick={interrupt} className="cursor-pointer rounded-lg border border-amber-400/30 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/10">Ctrl + C</button>}
        {state === "error" && <button type="button" onClick={openTerminal} className="cursor-pointer rounded-lg bg-cyan-400 px-3 py-1.5 text-xs font-semibold text-slate-950">Reconnect</button>}
      </div>
    </div>
    <div className="border-b border-white/10 px-5 py-2 font-mono text-xs text-cyan-300 group-data-[theme=light]:border-slate-200">{workingDirectory || "Working directory will appear after the terminal connects."}</div>
    <pre ref={outputRef} className="min-h-56 max-h-96 overflow-auto whitespace-pre-wrap break-words bg-slate-950 p-5 font-mono text-xs leading-6 text-slate-100">{output || "Terminal output will appear here."}</pre>
    <form onSubmit={submit} className="flex gap-2 border-t border-white/10 p-3 group-data-[theme=light]:border-slate-200">
      <span className="pt-2 font-mono text-sm text-cyan-300">$</span><input ref={commandRef} value={command} onChange={(event) => setCommand(event.target.value)} disabled={state !== "ready"} placeholder={state === "ready" ? "Type a command and press Enter" : "Connecting terminal…"} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-slate-900 px-3 py-2 font-mono text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-400 disabled:cursor-not-allowed disabled:opacity-50 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-slate-50 group-data-[theme=light]:text-slate-950" /><button disabled={state !== "ready" || !command.trim()} className="cursor-pointer rounded-lg border border-cyan-400/30 px-3 py-2 text-xs font-semibold text-cyan-200 disabled:cursor-not-allowed disabled:opacity-40">Run</button>
    </form>
  </section>;
}
