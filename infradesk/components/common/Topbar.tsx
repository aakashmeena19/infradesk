"use client";

import { useEffect, useRef } from "react";

export function Topbar({ onToggleTheme, sidebarCollapsed }: { onToggleTheme: () => void; sidebarCollapsed: boolean }) {
  const dateRef = useRef<HTMLParagraphElement>(null);
  const timeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      if (dateRef.current) dateRef.current.textContent = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }).format(now);
      if (timeRef.current) timeRef.current.textContent = `${new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true }).format(now)} IST`;
    };
    updateTime();
    const interval = window.setInterval(updateTime, 1000);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <header className={`fixed inset-x-0 top-0 z-20 flex h-16 items-center justify-between border-b border-white/10 bg-slate-950/90 px-5 backdrop-blur transition-[left] duration-300 lg:px-8 ${sidebarCollapsed ? "lg:left-20" : "lg:left-64"}`}>
      <div className="flex items-center gap-3 lg:hidden">
        <span className="grid h-8 w-8 place-items-center rounded-md bg-slate-950 text-xs font-bold text-white">&lt;/&gt;</span>
        <span className="font-semibold">InfraDesk</span>
      </div>
      <div className="hidden items-center gap-4 lg:flex"><div className="flex items-center gap-2 text-sm text-slate-500"><span className="h-2 w-2 rounded-full bg-emerald-400" />Platform healthy</div><div className="h-6 w-px bg-white/10" /><div className="text-right"><p ref={dateRef} className="text-xs font-medium text-slate-300">Loading date...</p><p ref={timeRef} className="mt-0.5 font-mono text-[11px] text-cyan-300">--:--:-- IST</p></div></div>
      <div className="flex items-center gap-4">
        <button onClick={onToggleTheme} aria-label="Toggle color theme" className="relative flex h-7 w-12 items-center rounded-full border border-white/10 bg-slate-800 p-0.5 transition-colors duration-300">
          <span className="grid h-6 w-6 translate-x-5 place-items-center rounded-full bg-slate-950 text-white shadow-sm transition-transform duration-300 group-data-[theme=light]:translate-x-0 group-data-[theme=light]:bg-white group-data-[theme=light]:text-slate-700">
            <svg viewBox="0 0 24 24" className="hidden h-3 w-3 fill-none stroke-current stroke-2 group-data-[theme=light]:block" aria-hidden="true"><circle cx="12" cy="12" r="3.3" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" /></svg>
            <svg viewBox="0 0 24 24" className="block h-3 w-3 fill-current group-data-[theme=light]:hidden" aria-hidden="true"><path d="M20.6 15.4A8.5 8.5 0 0 1 8.6 3.4a.55.55 0 0 0-.65-.7A9.5 9.5 0 1 0 21.3 16a.55.55 0 0 0-.7-.6Z" /></svg>
          </span>
        </button>
        <button aria-label="Notifications" className="relative grid h-9 w-9 place-items-center rounded-md border border-white/10 text-slate-400 transition hover:bg-white/5 hover:text-white">♢<span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-cyan-400" /></button>
        <div className="hidden h-8 w-px bg-white/10 sm:block" />
        <div className="flex items-center gap-3"><div className="grid h-8 w-8 place-items-center rounded-full bg-indigo-500/30 text-xs font-semibold text-indigo-200">AM</div><div className="hidden sm:block"><p className="text-sm font-medium text-white">Akash Meena</p><p className="text-xs text-slate-500">Administrator</p></div></div>
      </div>
    </header>
  );
}
