"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useState } from "react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [isLight, setIsLight] = useState(() =>
    typeof window === "undefined" || document.documentElement.dataset.theme !== "dark",
  );
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const toggleTheme = () => {
    const nextIsLight = !isLight;
    setIsLight(nextIsLight);
    document.documentElement.dataset.theme = nextIsLight ? "light" : "dark";
    window.localStorage.setItem("infradesk-theme", nextIsLight ? "light" : "dark");
  };

  if (pathname === "/login") {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 transition-colors duration-300">
      <Sidebar collapsed={isSidebarCollapsed} onToggle={() => setIsSidebarCollapsed((value) => !value)} />
      <Topbar onToggleTheme={toggleTheme} sidebarCollapsed={isSidebarCollapsed} />
      <main className={`px-5 pb-10 pt-24 transition-[margin] duration-300 lg:px-8 ${isSidebarCollapsed ? "lg:ml-20" : "lg:ml-64"}`}>{children}</main>
    </div>
  );
}
