"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
    const result = await response.json();
    setLoading(false);
    if (!response.ok) return setError(result.error ?? "Unable to sign in.");
    router.replace(result.redirectTo ?? "/dashboard");
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-6 text-slate-100 sm:grid sm:place-items-center sm:p-8">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] w-full max-w-5xl overflow-hidden rounded-xl border border-white/10 bg-slate-900 shadow-xl shadow-black/20 sm:min-h-[560px]">
        <section className="relative hidden w-[50%] overflow-hidden border-r border-white/10 bg-slate-900 p-12 lg:flex lg:flex-col lg:justify-between">
          <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl" />
          <div className="absolute -bottom-32 right-0 h-80 w-80 rounded-full bg-indigo-500/10 blur-3xl" />

          <div className="relative flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-md bg-slate-950 text-sm font-bold text-white shadow-sm">
              &lt;/&gt;
            </div>
            <span className="text-xl font-semibold tracking-tight">InfraDesk</span>
          </div>

          <div className="relative max-w-md">
            <p className="mb-5 inline-flex rounded-md border border-cyan-300/15 bg-cyan-400/10 px-3 py-1 text-xs font-medium text-cyan-200">
              INFRASTRUCTURE WORKSPACE
            </p>
            <h1 className="text-5xl font-semibold leading-tight tracking-tight text-white">
              Your infrastructure, under control.
            </h1>
            <p className="mt-5 max-w-sm text-base leading-7 text-slate-400">
              Monitor servers, manage deployments and keep every critical operation in one secure workspace.
            </p>
          </div>

          <div className="relative grid grid-cols-3 gap-3">
            {[
              ["12", "Servers online"],
              ["99.98%", "Platform uptime"],
              ["24/7", "System monitoring"],
            ].map(([value, label]) => (
              <div key={label} className="rounded-lg border border-white/10 bg-white/5 p-4 backdrop-blur">
                <p className="text-lg font-semibold text-white">{value}</p>
                <p className="mt-1 text-xs leading-5 text-slate-400">{label}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-1 flex-col justify-center bg-slate-950 px-6 py-10 sm:px-12 lg:px-16">
          <div className="mb-14 flex items-center gap-3 lg:hidden">
            <div className="grid h-9 w-9 place-items-center rounded-md bg-slate-950 text-xs font-bold text-white">&lt;/&gt;</div>
            <span className="text-xl font-semibold">InfraDesk</span>
          </div>

          <div className="mx-auto w-full max-w-sm">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-white">Sign in to InfraDesk</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                Sign in to access your infrastructure workspace.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-9 space-y-5">
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-200">Email address</span>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="name@company.com"
                  required
                  className="h-10 w-full rounded-md border border-slate-700 bg-slate-900 px-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-cyan-400 focus:ring-4 focus:ring-cyan-400/10"
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-200">Password</span>
                <input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  required
                  className="h-10 w-full rounded-md border border-slate-700 bg-slate-900 px-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-cyan-400 focus:ring-4 focus:ring-cyan-400/10"
                />
              </label>

              {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/10 px-3 py-2 text-sm text-rose-300">{error}</p>}
              <button
                type="submit"
                disabled={loading}
                className="flex h-10 w-full items-center justify-center rounded-md bg-cyan-400 px-4 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 focus:outline-none focus:ring-4 focus:ring-cyan-400/25"
              >
                {loading ? "Signing in..." : "Sign in to InfraDesk"}
              </button>
            </form>

            <p className="mt-9 text-center text-xs leading-5 text-slate-500">
              Protected by enterprise-grade encryption and access controls.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
