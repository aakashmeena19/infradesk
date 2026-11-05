type GoDaddyDomain = { domain?: string };
type GoDaddyRecord = { type?: string; name?: string; data?: string; ttl?: number };

const apiBase = process.env.GODADDY_API_ENV === "ote" ? "https://api.ote-godaddy.com/v1" : "https://api.godaddy.com/v1";

function authorizationHeader() {
  const rawToken = process.env.GODADDY_API_TOKEN?.trim();
  const key = process.env.GODADDY_API_KEY?.trim();
  const secret = process.env.GODADDY_API_SECRET?.trim();

  if (key && secret) return `sso-key ${key}:${secret}`;
  if (!rawToken) throw new Error("GoDaddy API credentials are not configured.");
  if (/^(sso-key|bearer)\s/i.test(rawToken)) return rawToken;
  return `Bearer ${rawToken}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    cache: "no-store",
    headers: { Authorization: authorizationHeader(), Accept: "application/json", ...init?.headers },
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`GoDaddy request failed (${response.status})${body ? `: ${body.slice(0, 240)}` : ""}`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export async function getDomains() {
  const data = await request<GoDaddyDomain[] | { data?: GoDaddyDomain[] }>("/domains?limit=100");
  const domains = Array.isArray(data) ? data : data.data ?? [];
  return domains.map((item) => item.domain?.toLowerCase()).filter((domain): domain is string => Boolean(domain)).sort();
}

export async function getARecords(domain: string) {
  const data = await request<GoDaddyRecord[] | { data?: GoDaddyRecord[] }>(`/domains/${encodeURIComponent(domain)}/records/A`);
  const records = Array.isArray(data) ? data : data.data ?? [];
  return records
    .filter((record) => record.name && record.data)
    .map((record) => ({ name: record.name!, value: record.data!, ttl: record.ttl ?? 600 }));
}

export async function putARecord(domain: string, name: string, value: string, ttl: number) {
  await request<void>(`/domains/${encodeURIComponent(domain)}/records/A/${encodeURIComponent(name)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify([{ data: value, ttl }]),
  });
}

export async function deleteARecord(domain: string, name: string) {
  await request<void>(`/domains/${encodeURIComponent(domain)}/records/A/${encodeURIComponent(name)}`, { method: "DELETE" });
}
