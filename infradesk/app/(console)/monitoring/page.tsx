"use client";

import { useEffect, useMemo, useState } from "react";
import { io, Socket } from "socket.io-client";

type Metric = {
  cpuPercent: number;
  ramTotalBytes: number;
  ramUsedBytes: number;
  diskTotalBytes: number | null;
  diskUsedBytes: number | null;
  diskFreeBytes: number | null;
  uptimeSeconds: number;
  createdAt: string;
};

type Heartbeat = {
  hostname: string;
  platform: string;
  release: string;
  architecture: string;
  workingDirectory: string;
  cpuCores: number;
  uptimeSeconds: number;
  isOnline: boolean;
  lastSeenAt: string;
};

type LiveMetric = Metric & Omit<Heartbeat, "isOnline" | "lastSeenAt" | "uptimeSeconds">;

function percent(used: number | null, total: number | null) {
  if (used === null || total === null || total <= 0) return null;
  return Math.min(100, Math.max(0, (used / total) * 100));
}

function bytes(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "Unavailable";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(Math.max(value, 1)) / Math.log(1024)));
  return `${(value / 1024 ** index).toFixed(index >= 3 ? 1 : 0)} ${units[index]}`;
}

function uptime(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function MetricChart({ title, value, unit, samples, color }: { title: string; value: string; unit: string; samples: number[]; color: "cyan" | "violet" }) {
  const points = samples.length > 1 ? samples.map((sample, index) => `${(index / (samples.length - 1)) * 100},${100 - Math.max(0, Math.min(100, sample))}`).join(" ") : "0,100 100,100";
  const palette = color === "cyan" ? { stroke: "#22d3ee", fill: "rgba(34,211,238,.12)", text: "text-cyan-300" } : { stroke: "#a78bfa", fill: "rgba(167,139,250,.12)", text: "text-violet-300" };
  return <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><div className="flex items-start justify-between"><div><p className="text-sm font-semibold text-white group-data-[theme=light]:text-slate-900">{title}</p><p className={`mt-3 text-3xl font-semibold tracking-tight ${palette.text}`}>{value}<span className="ml-1 text-sm font-medium text-slate-500">{unit}</span></p></div><span className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${color === "cyan" ? "bg-cyan-400/10 text-cyan-300" : "bg-violet-400/10 text-violet-300"}`}>LIVE</span></div><div className="mt-6 h-28 overflow-hidden"><svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full" aria-label={`${title} history`}><path d="M 0 100 L ${points} L 100 100 Z" fill={palette.fill} /><polyline points={points} fill="none" stroke={palette.stroke} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" /></svg></div><div className="mt-2 flex justify-between text-[11px] font-medium text-slate-500"><span>Earlier</span><span>Now</span></div></section>;
}

export default function MonitoringPage() {
  const [heartbeat, setHeartbeat] = useState<Heartbeat | null>(null);
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [socketConnected, setSocketConnected] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const response = await fetch("/api/monitoring", { cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Unable to load monitoring data.");
        if (mounted) { setHeartbeat(body.heartbeat); setMetrics(body.metrics); }
      } catch (caught) { if (mounted) setError(caught instanceof Error ? caught.message : "Unable to load monitoring data."); }
    })();

    const socket: Socket = io({ path: "/socket.io", transports: ["websocket"] });
    socket.on("connect", () => { setSocketConnected(true); socket.emit("monitoring:subscribe"); });
    socket.on("disconnect", () => setSocketConnected(false));
    socket.on("connect_error", () => setSocketConnected(false));
    socket.on("monitoring:status", (status: { connected?: boolean; metrics?: LiveMetric | null }) => {
      if (!status.connected) setHeartbeat((current) => current ? { ...current, isOnline: false } : current);
    });
    socket.on("monitoring:metric", (metric: LiveMetric) => {
      if (!metric || typeof metric.cpuPercent !== "number") return;
      const { hostname, platform, release, architecture, workingDirectory, cpuCores, ...snapshot } = metric;
      setMetrics((current) => [...current, snapshot].slice(-120));
      setHeartbeat({ hostname, platform, release, architecture, workingDirectory, cpuCores, uptimeSeconds: metric.uptimeSeconds, isOnline: true, lastSeenAt: metric.createdAt });
      setError("");
    });
    return () => { mounted = false; socket.close(); };
  }, []);

  const latest = metrics.at(-1) ?? null;
  const ramPercent = latest ? percent(latest.ramUsedBytes, latest.ramTotalBytes) : null;
  const diskPercent = latest ? percent(latest.diskUsedBytes, latest.diskTotalBytes) : null;
  const online = Boolean(heartbeat?.isOnline && socketConnected);
  const cpuHistory = useMemo(() => metrics.map((metric) => metric.cpuPercent), [metrics]);
  const ramHistory = useMemo(() => metrics.map((metric) => percent(metric.ramUsedBytes, metric.ramTotalBytes) ?? 0), [metrics]);

  return <div className="mx-auto max-w-7xl">
    <div className="flex flex-wrap items-end justify-between gap-5"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-cyan-300">Server health</p><h1 className="mt-3 text-3xl font-semibold tracking-tight text-white group-data-[theme=light]:text-slate-950">Monitoring</h1><p className="mt-2 text-sm text-slate-400 group-data-[theme=light]:text-slate-500">Live system metrics from the server running InfraDesk.</p></div><div className={`flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold ${online ? "bg-emerald-400/10 text-emerald-300" : "bg-amber-400/10 text-amber-300"}`}><span className={`h-2 w-2 rounded-full ${online ? "bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,.9)]" : "bg-amber-400"}`} />{online ? "Live connected" : "Agent offline"}</div></div>
    {error && <div className="mt-6 rounded-xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-300">{error}</div>}
    <section className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><article className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><p className="text-sm font-medium text-slate-400">CPU usage</p><div className="mt-4 flex items-end justify-between"><p className="text-3xl font-semibold text-white group-data-[theme=light]:text-slate-950">{latest ? `${latest.cpuPercent.toFixed(1)}%` : "—"}</p><span className="text-xs font-medium text-cyan-300">{heartbeat ? `${heartbeat.cpuCores} cores` : "Waiting"}</span></div><div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/5 group-data-[theme=light]:bg-slate-100"><span className="block h-full rounded-full bg-cyan-400 transition-all duration-500" style={{ width: `${latest?.cpuPercent ?? 0}%` }} /></div></article><article className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><p className="text-sm font-medium text-slate-400">Memory</p><div className="mt-4 flex items-end justify-between"><p className="text-3xl font-semibold text-white group-data-[theme=light]:text-slate-950">{ramPercent === null ? "—" : `${ramPercent.toFixed(0)}%`}</p><span className="text-xs font-medium text-violet-300">{latest ? `${bytes(latest.ramUsedBytes)} used` : "Waiting"}</span></div><div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/5 group-data-[theme=light]:bg-slate-100"><span className="block h-full rounded-full bg-violet-400 transition-all duration-500" style={{ width: `${ramPercent ?? 0}%` }} /></div></article><article className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><p className="text-sm font-medium text-slate-400">Disk storage</p><div className="mt-4 flex items-end justify-between"><p className="text-3xl font-semibold text-white group-data-[theme=light]:text-slate-950">{diskPercent === null ? "—" : `${diskPercent.toFixed(0)}%`}</p><span className="text-xs font-medium text-amber-300">{latest ? bytes(latest.diskFreeBytes) : "Waiting"} free</span></div><div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/5 group-data-[theme=light]:bg-slate-100"><span className="block h-full rounded-full bg-amber-400 transition-all duration-500" style={{ width: `${diskPercent ?? 0}%` }} /></div></article><article className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><p className="text-sm font-medium text-slate-400">System uptime</p><div className="mt-4 flex items-end justify-between"><p className="text-3xl font-semibold text-white group-data-[theme=light]:text-slate-950">{latest ? uptime(latest.uptimeSeconds) : "—"}</p><span className="text-xs font-medium text-emerald-300">Operational</span></div><p className="mt-5 text-xs text-slate-500">Last sample {heartbeat ? new Date(heartbeat.lastSeenAt).toLocaleTimeString() : "not received"}</p></article></section>
    <section className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(290px,.85fr)]"><div className="grid gap-6 lg:grid-cols-2"><MetricChart title="CPU activity" value={latest ? latest.cpuPercent.toFixed(1) : "—"} unit="%" samples={cpuHistory} color="cyan" /><MetricChart title="Memory activity" value={ramPercent === null ? "—" : ramPercent.toFixed(1)} unit="%" samples={ramHistory} color="violet" /></div><aside className="rounded-2xl border border-white/10 bg-slate-900/70 p-6 group-data-[theme=light]:border-slate-200 group-data-[theme=light]:bg-white"><p className="text-sm font-semibold text-white group-data-[theme=light]:text-slate-900">Server details</p><div className="mt-5 space-y-4 text-sm"><div className="flex items-center justify-between gap-5"><span className="text-slate-500">Hostname</span><span className="max-w-[190px] truncate font-medium text-slate-200 group-data-[theme=light]:text-slate-800">{heartbeat?.hostname ?? "—"}</span></div><div className="flex items-center justify-between gap-5"><span className="text-slate-500">Operating system</span><span className="font-medium text-slate-200 group-data-[theme=light]:text-slate-800">{heartbeat ? `${heartbeat.platform} · ${heartbeat.architecture}` : "—"}</span></div><div className="flex items-center justify-between gap-5"><span className="text-slate-500">OS release</span><span className="max-w-[160px] truncate font-medium text-slate-200 group-data-[theme=light]:text-slate-800">{heartbeat?.release ?? "—"}</span></div><div className="border-t border-white/10 pt-4 group-data-[theme=light]:border-slate-100"><span className="text-slate-500">Agent working directory</span><p title={heartbeat?.workingDirectory} className="mt-2 break-all font-mono text-xs leading-5 text-cyan-300 group-data-[theme=light]:text-cyan-700">{heartbeat?.workingDirectory ?? "Waiting for agent…"}</p></div></div></aside></section>
    <p className="mt-5 text-xs text-slate-500">Metrics are collected every 15 seconds and retained for 30 days. Charts show the latest {metrics.length} samples.</p>
  </div>;
}
