import { useEffect, useState } from "react";
import { AlertTriangle, ExternalLink, FolderGit2, Globe, Briefcase } from "lucide-react";
import { api, VERDICT_COLOR, VERDICT_TONE, type Candidate, type Claim } from "@/api";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { DonutChart } from "@/components/ui/donut-chart";
import { Progress } from "@/components/ui/progress";
import { RadialProgress } from "@/components/ui/radial-progress";
import { Tabs } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";

const SOURCE_ICON = { github: FolderGit2, web: Globe, work: Briefcase } as const;

function ClaimRow({ c }: { c: Claim }) {
  return (
    <li className="flex flex-col gap-3 rounded-[24px] bg-foreground/[0.03] p-4 [corner-shape:squircle]">
      <div className="flex flex-wrap items-start gap-2">
        <p className="min-w-0 flex-1 text-sm font-semibold leading-snug">{c.text}</p>
        <Badge tone="neutral" size="sm">{c.type}</Badge>
        <Badge tone={VERDICT_TONE[c.verdict]} size="sm">{c.verdict}</Badge>
      </div>
      <div className="flex items-center gap-3">
        <Progress value={Math.round(c.confidence * 100)} className="h-1.5 max-w-48" />
        <span className="font-mono text-xs tabular-nums text-muted-foreground">{Math.round(c.confidence * 100)}%</span>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{c.reason}</p>
      {c.evidence.length > 0 && (
        <Disclosure title={`${c.evidence.length} evidence item${c.evidence.length > 1 ? "s" : ""}`} defaultOpen={false} className="-ml-3">
          <ul className="flex flex-col gap-2 px-3 pb-1">
            {c.evidence.map((e, i) => {
              const Icon = SOURCE_ICON[e.source as keyof typeof SOURCE_ICON] ?? Globe;
              return (
                <li key={i} className="rounded-[16px] bg-background p-3 text-xs [corner-shape:squircle]">
                  <div className="mb-1 flex items-center gap-2 font-semibold">
                    <Icon className="size-3.5 text-brand" />
                    {/^https?:\/\//i.test(e.url) ? (
                      <a href={e.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-brand">
                        {e.title} <ExternalLink className="size-3" />
                      </a>
                    ) : e.title}
                    <span className="ml-auto font-mono font-normal text-muted-foreground">match {e.score.toFixed(2)}</span>
                  </div>
                  <p className="line-clamp-3 text-muted-foreground">{e.text}</p>
                </li>
              );
            })}
          </ul>
        </Disclosure>
      )}
    </li>
  );
}

export default function Report({ id }: { id: string }) {
  const [c, setC] = useState<Candidate | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    api.candidate(id).then(setC).catch((e) => { setMissing(true); toast.error("Could not load report", { description: e.message }); });
  }, [id]);

  if (missing) return <Card><CardTitle>Report not found</CardTitle></Card>;
  if (!c) return <p className="text-muted-foreground">Loading…</p>;
  const r = c.report;
  const verdicts = ["Verified", "Partially Supported", "Unsupported/Flagged"] as const;
  const list = (claims: Claim[]) =>
    claims.length ? <ul className="flex flex-col gap-3 pt-4">{claims.map((cl) => <ClaimRow key={cl.id} c={cl} />)}</ul>
      : <p className="pt-6 text-center text-sm text-muted-foreground">No claims here.</p>;

  return (
    <div className="flex flex-col gap-6">
      <div className="hero-rise flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <p className="text-sm font-semibold text-brand">Evidence report</p>
          <h1 className="font-title text-5xl tracking-tight">{c.name}</h1>
        </div>
        <Badge tone="brand">{r.mode}</Badge>
        <Badge tone="neutral">Consent {c.consent_at.slice(0, 10)}</Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="items-center justify-center">
          <RadialProgress value={r.overall} label="Overall evidence score" caption="evidence score" format={(v) => `${Math.round(v)}`} />
        </Card>
        <Card>
          <CardTitle>Verdicts</CardTitle>
          <DonutChart label="Claims by verdict" totalLabel="claims" className="max-w-64 self-center"
            data={verdicts.map((v) => ({ label: v, value: r.counts[v], color: VERDICT_COLOR[v] }))} />
        </Card>
        <Card>
          <CardTitle>Evidence collected</CardTitle>
          <CardDescription>{r.evidence_count} items from independent sources</CardDescription>
          <ul className="flex flex-col gap-2 text-sm">
            {Object.entries(r.agents).map(([agent, n]) => (
              <li key={agent} className="flex justify-between gap-2">
                <span className="text-foreground/70">{agent}</span><span className="font-mono tabular-nums">{n}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {r.errors.map((e, i) => (
        <div key={i} className="flex items-start gap-3 rounded-[20px] bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-400 [corner-shape:squircle]">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />{e}
        </div>
      ))}

      <Card>
        <CardTitle>Claim-by-claim</CardTitle>
        <Tabs
          items={[
            { value: "all", label: `All ${r.claims.length}`, content: list(r.claims) },
            ...verdicts.map((v) => ({
              value: v, label: `${v.split(/[ /]/)[0]} ${r.counts[v]}`, content: list(r.claims.filter((cl) => cl.verdict === v)),
            })),
          ]}
        />
      </Card>
    </div>
  );
}
