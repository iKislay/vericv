import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { api, type Candidate } from "@/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { HorizontalBarChart } from "@/components/ui/horizontal-bar-chart";
import { StatTile } from "@/components/ui/stat-tile";
import { toast } from "@/components/ui/toast";

export default function Dashboard() {
  const [rows, setRows] = useState<Candidate[] | null>(null);

  useEffect(() => {
    api.candidates().then(setRows).catch((e) => { setRows([]); toast.error("Could not load candidates", { description: e.message }); });
  }, []);

  if (!rows) return <p className="text-muted-foreground">Loading…</p>;
  if (!rows.length)
    return (
      <Card className="items-center py-16 text-center">
        <CardTitle>No candidates yet</CardTitle>
        <CardDescription>Verify a CV and it will appear here, ranked by evidence score.</CardDescription>
        <Button onClick={() => (location.hash = "/")}>Verify a CV</Button>
      </Card>
    );

  const claims = rows.reduce((n, c) => n + c.report.claims.length, 0);
  const flagged = rows.reduce((n, c) => n + c.report.counts["Unsupported/Flagged"], 0);
  const avg = Math.round(rows.reduce((n, c) => n + c.overall, 0) / rows.length);

  return (
    <div className="flex flex-col gap-6">
      <div className="hero-rise">
        <h1 className="font-title text-5xl tracking-tight">Recruiter dashboard</h1>
        <p className="mt-2 text-foreground/60">Candidates ranked by how much of their CV is backed by evidence.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Candidates" value={rows.length} />
        <StatTile label="Average evidence score" value={avg} format={(v) => `${Math.round(v)}/100`} />
        <StatTile label="Flagged claims" value={flagged} caption={`of ${claims} claims checked`} color="var(--bad)" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <Card>
          <CardTitle>Ranking</CardTitle>
          <HorizontalBarChart label="Evidence score by candidate" max={100}
            data={rows.map((c) => ({ label: c.name, value: c.overall }))} format={(v) => `${Math.round(v)}`} />
        </Card>

        <div className="flex flex-col gap-3">
          {rows.map((c, i) => (
            <a key={c.id} href={`#/report/${c.id}`}
              className="group flex items-center gap-4 rounded-[28px] bg-card p-5 transition-colors [corner-shape:squircle] hover:bg-foreground/[0.06]">
              <span className="font-mono text-sm text-muted-foreground">#{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{c.name}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge tone="success" size="sm">{c.report.counts.Verified} verified</Badge>
                  <Badge tone="warning" size="sm">{c.report.counts["Partially Supported"]} partial</Badge>
                  <Badge tone="danger" size="sm">{c.report.counts["Unsupported/Flagged"]} flagged</Badge>
                </div>
              </div>
              <span className="font-mono text-2xl font-medium tabular-nums">{c.overall}</span>
              <ArrowUpRight className="size-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
