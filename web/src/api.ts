export type Verdict = "Verified" | "Partially Supported" | "Unsupported/Flagged";
export type Evidence = { source: string; title: string; url: string; text: string; score: number };
export type Claim = {
  id: string; type: string; text: string; verdict: Verdict; confidence: number;
  reason: string; flags: string[]; evidence: Evidence[];
};
export type Report = {
  claims: Claim[]; counts: Record<Verdict, number>; overall: number; errors: string[];
  evidence_count: number; mode: string; agents: Record<string, number>;
};
export type Candidate = { id: number; name: string; created_at: string; consent_at: string; overall: number; report: Report };

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.detail ?? `Request failed (${res.status})`);
  return body as T;
}

export const api = {
  verify: (form: FormData) => fetch("/api/verify", { method: "POST", body: form }).then((r) => json<{ id: number }>(r)),
  candidates: () => fetch("/api/candidates").then((r) => json<Candidate[]>(r)),
  candidate: (id: string) => fetch(`/api/report/${id}`).then((r) => json<Candidate>(r)),
};

export const VERDICT_TONE = { Verified: "success", "Partially Supported": "warning", "Unsupported/Flagged": "danger" } as const;
export const VERDICT_COLOR = { Verified: "var(--ok)", "Partially Supported": "var(--warn)", "Unsupported/Flagged": "var(--bad)" } as const;
