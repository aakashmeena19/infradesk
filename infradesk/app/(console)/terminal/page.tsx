"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";

type AgentStatus = { connected: boolean; workingDirectory: string | null };

export default function TerminalPage() {
  const socketRef = useRef<Socket | null>(null);
  const outputRef = useRef<HTMLPreElement>(null);
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [isLive, setIsLive] = useState(false);
  const [agentStatus, setAgentStatus] = useState<AgentStatus>({ connected: false, workingDirectory: null });
  const [error, setError] = useState("");

  useEffect(() => {
    const socket = io({ path: "/socket.io", transports: ["websocket"] });
    socketRef.current = socket;
    socket.on("connect", () => setIsLive(true));
    socket.on("disconnect", () => setIsLive(false));
    socket.on("connect_error", () => setIsLive(false));
    socket.on("agent:status", (status: AgentStatus) => setAgentStatus(status));
    socket.on("terminal:buffer", (buffer: unknown) => {
      if (typeof buffer === "string") setOutput(buffer);
    });
    socket.on("terminal:output", (chunk: unknown) => {
      if (typeof chunk === "string") setOutput((current) => `${current}${chunk}`.slice(-250_000));
    });
    socket.on("terminal:error", (event: { error?: string }) => {
      setError(event?.error ?? "You cannot use the terminal with your current role.");
    });
    return () => {
      socket.close();
    };
  }, []);

  useEffect(() => {
    const terminal = outputRef.current;
    if (terminal) terminal.scrollTop = terminal.scrollHeight;
  }, [output]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!input.trim() || !agentStatus.connected) return;
    setError("");
    socketRef.current?.emit("terminal:input", input);
    setInput("");
  }

  function interrupt() {
    socketRef.current?.emit("terminal:interrupt");
  }

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.18em] text-cyan-300">Infrastructure</p>
          <h1 className="mt-3 text-3xl font-semibold text-white">Terminal</h1>
          <p className="mt-2 text-sm text-slate-400">Persistent interactive shell on the connected server.</p>
          <p className="mt-2 font-mono text-xs text-slate-500">Working directory: <span className="text-cyan-300">{agentStatus.workingDirectory ?? "Agent not connected"}</span></p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${isLive && agentStatus.connected ? "bg-emerald-400/10 text-emerald-300" : "bg-amber-400/10 text-amber-300"}`}>
          <span className={`mr-2 inline-block h-1.5 w-1.5 rounded-full ${isLive && agentStatus.connected ? "bg-emerald-400" : "bg-amber-400"}`} />
          {isLive && agentStatus.connected ? "Terminal connected" : "Connecting…"}
        </span>
      </div>

      {error && <div className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-rose-400/25 bg-rose-400/10 px-4 py-3 text-sm text-rose-200"><span>{error}</span><button type="button" onClick={() => setError("")} className="text-rose-200/70 hover:text-rose-100" aria-label="Dismiss error">×</button></div>}

      <section className="mt-7 flex h-[calc(100vh-19rem)] min-h-[360px] flex-col overflow-hidden border border-white/10 bg-slate-950">
        <pre ref={outputRef} className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words p-5 font-mono text-sm leading-6 text-slate-200">{output || "Waiting for terminal session…"}</pre>
        <form onSubmit={submit} className="flex shrink-0 border-t border-white/10 bg-slate-900 p-3">
          <span className="flex h-11 items-center px-3 font-mono text-cyan-300">›</span>
          <input autoFocus value={input} onChange={(event) => setInput(event.target.value)} disabled={!agentStatus.connected} placeholder={agentStatus.connected ? "Type a command and press Enter" : "Waiting for the server agent…"} className="h-11 min-w-0 flex-1 bg-transparent font-mono text-sm text-white outline-none placeholder:text-slate-600 disabled:cursor-not-allowed" />
          <button type="button" onClick={interrupt} disabled={!agentStatus.connected} className="mr-2 rounded-lg border border-rose-400/25 px-4 text-sm font-medium text-rose-300 transition hover:bg-rose-400/10 disabled:cursor-not-allowed disabled:opacity-40">Ctrl + C</button>
          <button disabled={!agentStatus.connected || !input.trim()} className="rounded-lg bg-cyan-400 px-5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40">Enter</button>
        </form>
      </section>
      <p className="mt-3 text-xs text-slate-500">This session stays open while the agent is running. Use <span className="font-mono text-slate-300">cd folder</span>, then run the next command in the same folder. Ctrl + C restarts the managed shell.</p>
    </div>
  );
}
