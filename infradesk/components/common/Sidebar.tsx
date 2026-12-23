"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

const navigation = [
  { section: "Operations", items: [
    { href: "/dashboard", label: "Dashboard", icon: "⌂", permission: "dashboard.view" },
    { href: "/monitoring", label: "Monitoring", icon: "◌", permission: "monitoring.view" },
    { href: "/projects", label: "Projects", icon: "◇", permission: "projects.view" },
    { href: "/applications", label: "Applications", icon: "▣", permission: "projects.view" },
    { href: "/deployments", label: "Deployments", icon: "↗", permission: "nginx.manage" },
    { href: "/terminal", label: "Terminal", icon: ">_", permission: "terminal.execute" },
  ] },
  { section: "Network & Data", items: [
    { href: "/dns", label: "DNS", icon: "⌁", permission: "dns.view" },
    { href: "/mysql", label: "MySQL", icon: "▣", permission: "databases.view" },
    { href: "/postgresql", label: "PostgreSQL", icon: "◫", permission: "databases.view" },
  ] },
  { section: "Administration", items: [
    { href: "/admin", label: "Admin", icon: "⚙", superAdmin: true },
    { href: "/roles", label: "Roles", icon: "◫", superAdmin: true },
    { href: "/agent", label: "Agent", icon: "✦", permission: "agent.workspace.manage" },
    { href: "/admin-logs", label: "Admin logs", icon: "≡", permission: "audit_logs.view" },
  ] },
];

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const pathname = usePathname();
  const [access, setAccess] = useState<{ isSuperAdmin: boolean; permissions: string[] } | null>(null);
  useEffect(() => { let mounted = true; void fetch("/api/auth/access", { cache: "no-store" }).then(async (response) => { const body = await response.json().catch(() => ({})); if (mounted && response.ok) setAccess(body.data); }).catch(() => {}); return () => { mounted = false; }; }, []);

  return (
    <aside className={`fixed inset-y-0 left-0 z-30 hidden h-dvh overflow-hidden border-r border-white/10 bg-slate-900 transition-[width] duration-300 lg:flex lg:flex-col ${collapsed ? "w-20" : "w-64"}`}>
      <div className={`flex h-16 items-center border-b border-white/10 px-4 ${collapsed ? "justify-center" : "justify-between"}`}>
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-slate-950 text-xs font-bold text-white shadow-sm">&lt;/&gt;</span>
          {!collapsed && <div className="min-w-0"><p className="truncate text-sm font-semibold tracking-tight text-white">InfraDesk</p><p className="mt-0.5 text-[10px] font-medium text-slate-500">Server workspace</p></div>}
        </div>
        {!collapsed && <button onClick={onToggle} aria-label="Collapse sidebar" className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-500 transition hover:bg-white/5 hover:text-white">‹</button>}
      </div>
      {collapsed && <button onClick={onToggle} aria-label="Expand sidebar" className="mx-auto mt-3 grid h-8 w-8 place-items-center rounded-md text-slate-500 transition hover:bg-white/5 hover:text-white">›</button>}
      <nav className={`sidebar-scroll min-h-0 flex-1 space-y-6 overflow-y-auto py-4 ${collapsed ? "px-3" : "px-3"}`}>
        {navigation.map((group) => { const items = group.items.filter((item) => access && (access.isSuperAdmin || (item.superAdmin ? false : access.permissions.includes(item.permission ?? "")))); if (!items.length) return null; return <div key={group.section} className="space-y-1">
          {!collapsed && <p className="mb-2 px-2 text-[11px] font-semibold tracking-[0.02em] text-slate-500">{group.section}</p>}
          {items.map((item) => <Link title={collapsed ? item.label : undefined} key={item.label} href={item.href} className={`flex h-9 rounded-md text-sm font-medium transition ${collapsed ? "justify-center" : "items-center gap-3 px-2"} ${pathname === item.href ? "bg-cyan-400/10 text-cyan-200 ring-1 ring-inset ring-cyan-400/15" : "text-slate-400 hover:bg-white/5 hover:text-white"}`}>
            <span className="grid h-5 w-5 place-items-center text-base text-slate-500">{item.icon}</span>{!collapsed && item.label}
          </Link>)}
        </div>; })}
      </nav>

      <div className={`m-3 mt-2 shrink-0 rounded-md border border-cyan-300/10 bg-cyan-400/5 p-3 ${collapsed ? "grid h-9 w-9 place-items-center p-0" : ""}`}>
        <div className="flex items-center gap-2 text-xs font-medium text-cyan-200"><span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />{!collapsed && "All systems operational"}</div>
        {!collapsed && <p className="mt-2 text-xs leading-5 text-slate-500">Last health check: just now</p>}
      </div>
    </aside>
  );
}
