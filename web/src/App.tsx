import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { HaloText } from "@/components/ui/halo-text";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { cn } from "@/lib/utils";
import Dashboard from "./pages/Dashboard";
import Report from "./pages/Report";
import Verify from "./pages/Verify";

// shortcut: tiny hash router (3 pages); swap for react-router if pages grow
function useHash() {
  const [hash, setHash] = useState(location.hash.slice(1) || "/");
  useEffect(() => {
    const on = () => { setHash(location.hash.slice(1) || "/"); scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash;
}

export default function App() {
  const path = useHash();
  const report = path.match(/^\/report\/(\d+)$/);
  const nav = [{ href: "#/", label: "Verify", on: path === "/" }, { href: "#/dashboard", label: "Dashboard", on: path === "/dashboard" || !!report }];

  return (
    <div className="min-h-dvh">
      <header className="sticky top-3 z-40 mx-auto mt-3 flex w-[min(100%-2rem,72rem)] items-center gap-2 rounded-[22px] px-3 py-2 liquid-glass [corner-shape:squircle]">
        <a href="#/" className="mr-auto flex items-center gap-2 px-2 text-lg font-bold">
          <ShieldCheck className="size-5 text-brand" />
          <HaloText palette="ocean">VeriCV</HaloText>
        </a>
        {nav.map((n) => (
          <a key={n.href} href={n.href}
            className={cn("rounded-[14px] px-3.5 py-1.5 text-sm font-semibold transition-colors",
              n.on ? "bg-foreground/[0.07] text-foreground" : "text-foreground/55 hover:text-foreground")}>
            {n.label}
          </a>
        ))}
        <ThemeToggle />
      </header>
      <main className="mx-auto w-[min(100%-2rem,72rem)] py-10">
        {report ? <Report id={report[1]} /> : path === "/dashboard" ? <Dashboard /> : <Verify />}
      </main>
      <footer className="pb-8 text-center text-xs text-muted-foreground">
        VeriCV is a first-pass screening aid. Flagged claims must be reviewed by a person. UI components from{" "}
        <a href="https://pixelui.dev" className="underline underline-offset-2 hover:text-foreground">Pixel UI</a>.
      </footer>
    </div>
  );
}
