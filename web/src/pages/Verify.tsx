import { useState, type FormEvent } from "react";
import { FileText, FolderGit2, Globe, Briefcase, UploadCloud } from "lucide-react";
import { api } from "@/api";
import { Button, type ButtonStatus } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DotGlobe } from "@/components/ui/dot-globe";
import { HaloText } from "@/components/ui/halo-text";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const AGENTS = [
  { icon: FileText, name: "Claim Extraction", text: "Breaks the CV into atomic claims" },
  { icon: FolderGit2, name: "Project Evidence", text: "Reads repositories, languages and READMEs" },
  { icon: Briefcase, name: "Work History", text: "Matches employers and dates" },
  { icon: Globe, name: "Web Presence", text: "Reads portfolio and public pages" },
];

export default function Verify() {
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<ButtonStatus>("idle");
  const [errors, setErrors] = useState<{ name?: string; file?: string; consent?: string }>({});

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const next = {
      name: String(form.get("name") ?? "").trim() ? undefined : "Enter the candidate's name",
      file: file ? undefined : "Choose a CV file",
      consent: consent ? undefined : "Consent is required before collecting evidence",
    };
    setErrors(next);
    if (next.name || next.file || next.consent) return;

    form.set("cv", file!);
    form.set("consent", "true");
    setStatus("loading");
    try {
      const { id } = await api.verify(form);
      setStatus("success");
      toast.success("Verification complete", { description: "Opening the evidence report" });
      setTimeout(() => (location.hash = `/report/${id}`), 600);
    } catch (err) {
      setStatus("error");
      toast.error("Verification failed", { description: (err as Error).message });
      setTimeout(() => setStatus("idle"), 1500);
    }
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-start">
      <section className="hero-rise lg:sticky lg:top-28">
        <p className="mb-4 text-sm font-semibold text-brand">Evidence-based CV verification</p>
        <h1 className="font-title text-5xl leading-[1.05] tracking-tight sm:text-6xl">
          Every claim, <HaloText palette="ocean" className="italic">backed by evidence.</HaloText>
        </h1>
        <p className="mt-5 max-w-md text-foreground/60">
          VeriCV splits a CV into atomic claims, sends agents to collect independent evidence, and gives each claim a
          verdict, a confidence score and links to the proof.
        </p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {AGENTS.map(({ icon: Icon, name, text }) => (
            <li key={name} className="flex gap-3 rounded-[20px] bg-card p-4 [corner-shape:squircle]">
              <Icon className="mt-0.5 size-4 shrink-0 text-brand" />
              <div>
                <p className="text-sm font-semibold">{name} Agent</p>
                <p className="text-xs text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <Card spotlight className="hero-rise relative [animation-delay:120ms]">
        {status === "loading" && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-5 bg-card/90 p-8 text-center backdrop-blur-sm">
            <DotGlobe animation="parallel" size={180} color="var(--brand)" label="Agents collecting evidence" />
            <div>
              <p className="font-semibold">Agents are collecting evidence…</p>
              <p className="text-sm text-muted-foreground">GitHub, work history and web pages are read in parallel. This takes 20–60 s.</p>
            </div>
          </div>
        )}
        <div>
          <CardTitle>Submit a CV</CardTitle>
          <CardDescription>PDF, DOCX or TXT, up to 5 MB. Evidence is collected only from what you provide here.</CardDescription>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <Input name="name" label="Candidate name" error={errors.name} autoComplete="off" />

          <label
            className={cn(
              "flex cursor-pointer items-center gap-4 rounded-[20px] border border-dashed border-foreground/15 bg-foreground/[0.03] p-4 transition-colors [corner-shape:squircle] hover:bg-foreground/[0.06]",
              errors.file && "border-red-500/60",
            )}
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-brand/10 text-brand">
              <UploadCloud className="size-5" />
            </span>
            <span className="min-w-0 text-sm">
              <span className="block truncate font-semibold">{file ? file.name : "Choose CV file"}</span>
              <span className={cn("text-xs", errors.file ? "text-red-500" : "text-muted-foreground")}>
                {errors.file ?? (file ? `${(file.size / 1024).toFixed(0)} KB` : "PDF · DOCX · TXT")}
              </span>
            </span>
            <input type="file" accept=".pdf,.docx,.txt" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>

          <Input name="github" label="GitHub profile (e.g. github.com/octocat)" autoComplete="off" />
          <Textarea name="urls" placeholder="Portfolio / personal website links, one per line" className="[&_textarea]:min-h-20" />
          <Textarea name="history" placeholder="Paste the LinkedIn Experience section or work history (LinkedIn blocks automated reading)" />

          <div className="flex items-start gap-3 px-1">
            <Checkbox id="consent" checked={consent} onCheckedChange={setConsent} aria-describedby="consent-text" />
            <label htmlFor="consent" id="consent-text" className="text-sm text-foreground/70">
              The candidate consents to VeriCV collecting evidence from the links and text above.
              {errors.consent && <span className="block text-xs font-medium text-red-500">{errors.consent}</span>}
            </label>
          </div>

          <Button type="submit" size="lg" block status={status}>
            Verify CV
          </Button>
        </form>
      </Card>
    </div>
  );
}
