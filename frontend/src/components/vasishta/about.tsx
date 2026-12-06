"use client";

// About Vasishta, as a system's About panel reads (macOS's About This Mac): the
// mark, the name and the version, a few lines of what this one is (the agent,
// the model, the interface, how it looks here), and a way to meet the people
// who make it. It opens from the desktop's system menu as a modal (AboutDialog)
// and lives at /about as a page (About); both draw the same body. The makers
// have a modal of their own (MakersDialog): each person at length, what they do,
// what they built here, and where to find them. The mark's rings draw in once
// (.draw); nothing loops. All in the app's tokens, so it wears the user's look.
import { useEffect, useState } from "react";
import type { AboutFacts } from "@/lib/about";
import { Icons } from "@/lib/icons";
import { usePrefs } from "@/lib/prefs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Working } from "@/components/motion";

const LOOKS: Record<string, string> = { halo: "Halo", minimal: "Minimal", slate: "Slate", glass: "Glass", parchment: "Parchment", retro: "Retro", notebook: "Notebook", zen: "Zen", arch: "Arch", vasishta: "Vasishta" };
const MODES: Record<string, string> = { dark: "Dark", light: "Light", system: "System" };

/** The people who make Vasishta. */
export const MAKERS = [
  {
    name: "Amit Madgula",
    initials: "AM",
    role: "Engineering",
    place: null as string | null,
    bio: "Builds Vasishta end to end: the agent and the kernel it runs on, the gate that keeps its calls honest, the services it reaches, and the first desktop it lives in.",
    built: ["The agent and its kernel", "The world and its gate", "Services, tools and subscriptions", "The first desktop"],
    links: [{ label: "LinkedIn", href: "https://www.linkedin.com/in/amit-madgula/" }],
  },
  {
    name: "Sergi Font",
    initials: "SF",
    role: "Senior Product Designer",
    place: "Amsterdam" as string | null,
    bio: "Designs the systems people work in every day: admin consoles, permissions, AI workflows and design systems. Prototypes in code, so an idea can be tried, not just shown.",
    built: ["The desktop’s revamp", "Appearance, Glass and Retro", "Help and the stage", "The living run"],
    links: [
      { label: "LinkedIn", href: "https://www.linkedin.com/in/sergifontfr/" },
      { label: "Portfolio", href: "https://sergidesign.com" },
    ],
  },
];

/** The mark, the name, the version and the facts: the About body, in a page card or a modal. */
function AboutBody({ facts, onMakers, titleId }: { facts: AboutFacts | null; onMakers?: () => void; titleId: string }) {
  const { theme } = usePrefs();
  const rows: [string, string][] = facts
    ? [
        ["Agent", facts.agent ?? "Not reachable"],
        ...(facts.model ? ([["Model", facts.model]] as [string, string][]) : []),
        ["Interface", facts.interface],
        ["Appearance", `${LOOKS[theme.look] ?? theme.look} · ${MODES[theme.mode] ?? theme.mode}`],
      ]
    : [];
  return (
    <div className="flex w-full flex-col items-center gap-7">
      <header className="flex flex-col items-center gap-3 text-center">
        <span className="relative grid size-24 place-items-center rounded-[28px] bg-secondary text-foreground shadow-card">
          {/* A soft halo under the mark, in the ink, never a colour of its own. */}
          <span aria-hidden className="absolute inset-3 rounded-full bg-foreground/5 blur-xl" />
          <Icons.Rings className="draw relative size-14" aria-hidden />
        </span>
        <h2 id={titleId} className="type-display mt-2">
          Vasishta
        </h2>
        <p className="text-ui text-muted-foreground">{facts ? `Version ${facts.version}` : <Working />}</p>
      </header>

      {rows.length ? (
        <dl className="grid w-full grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-ui">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-right text-muted-foreground">{label}</dt>
              <dd className="min-w-0 truncate text-foreground" title={value}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {/* Who makes it, as faces; the makers' own modal says the rest. */}
      <div className="flex flex-col items-center gap-3">
        <span className="flex -space-x-2" aria-hidden>
          {MAKERS.map((m) => (
            <span key={m.name} className="grid size-10 place-items-center rounded-full bg-foreground text-xs font-semibold text-background ring-2 ring-card">
              {m.initials}
            </span>
          ))}
        </span>
        <p className="text-ui text-muted-foreground">Made by Amit Madgula and Sergi Font</p>
        {onMakers ? (
          <Button variant="outline" size="sm" onClick={onMakers}>
            Meet the makers
          </Button>
        ) : null}
      </div>

      <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} Amit Madgula and Sergi Font</p>
    </div>
  );
}

/** About as a page (/about): the body on a card, the makers below it. */
export function About({ facts }: { facts: AboutFacts }) {
  return (
    <div className="grid min-h-full place-items-center gap-8 px-4 py-10">
      <section aria-labelledby="about-title" className="rise w-full max-w-lg rounded-2xl border border-border bg-card px-8 pt-10 pb-8 shadow-raised max-sm:px-5">
        <AboutBody facts={facts} titleId="about-title" />
      </section>
      <section aria-labelledby="makers-title" className="w-full max-w-lg">
        <h2 id="makers-title" className="label-sm pb-3 text-center">
          The makers
        </h2>
        <Makers />
      </section>
    </div>
  );
}

/** About as the system menu's modal: its facts read as it opens. */
export function AboutDialog({ open, onOpenChange, onMakers }: { open: boolean; onOpenChange: (open: boolean) => void; onMakers: () => void }) {
  const [facts, setFacts] = useState<AboutFacts | null>(null);
  useEffect(() => {
    if (!open || facts) return;
    let alive = true;
    fetch("/api/about")
      .then((res) => (res.ok ? (res.json() as Promise<AboutFacts>) : null))
      .then((read) => alive && read && setFacts(read))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, facts]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="max-w-md px-8 pt-10 pb-8 max-sm:px-5">
        <DialogTitle className="sr-only">About Vasishta</DialogTitle>
        <AboutBody facts={facts} onMakers={onMakers} titleId="about-dialog-title" />
      </DialogContent>
    </Dialog>
  );
}

/** Each maker at length: who they are, what they do, what they built here, where to find them. */
function Makers() {
  return (
    <ul className="flex flex-col gap-3">
      {MAKERS.map((m) => (
        <li key={m.name} className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-card">
          <div className="flex items-center gap-4">
            <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-foreground text-read font-semibold text-background">
              {m.initials}
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="text-lg font-semibold text-foreground">{m.name}</span>
              <span className="text-ui text-muted-foreground">{[m.role, m.place].filter(Boolean).join(" · ")}</span>
            </span>
          </div>
          <p className="text-ui text-foreground">{m.bio}</p>
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted-foreground">On Vasishta</p>
            <ul className="flex flex-wrap gap-2">
              {m.built.map((b) => (
                <li key={b} className="rounded-full bg-secondary px-2 py-1 text-ui text-foreground">
                  {b}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap gap-2">
            {m.links.map((l) => (
              <Button key={l.href} asChild variant="outline" size="sm" className="gap-2">
                <a href={l.href} target="_blank" rel="noreferrer" aria-label={`${m.name}: ${l.label} (opens in a new tab)`}>
                  {l.label}
                  <Icons.External className="size-3.5" />
                </a>
              </Button>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The makers' own modal, opened from About. */
export function MakersDialog({ open, onOpenChange, onBack }: { open: boolean; onOpenChange: (open: boolean) => void; onBack: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(88vh,48rem)] max-w-xl flex-col gap-5">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon-sm" aria-label="Back to About Vasishta" onClick={onBack} className="-ml-2 text-muted-foreground">
            <Icons.ArrowLeft />
          </Button>
          <DialogTitle>The makers</DialogTitle>
        </div>
        <DialogDescription className="-mt-3">The two people who build Vasishta.</DialogDescription>
        <div className="-mx-6 min-h-0 flex-1 overflow-y-auto px-6">
          <Makers />
        </div>
      </DialogContent>
    </Dialog>
  );
}
