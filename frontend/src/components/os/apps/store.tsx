"use client";

// The Store, as a desktop window draws it: a marketplace of everything the
// desktop can run. Two kinds of listing: the packages it offers to install
// (lib/store.ts: today the ones that come with Vasishta, built by `make
// store`), and the apps built into the desktop, which are always there and
// only open. The window frame (frame.tsx) holds the places (Discover, Apps,
// Integrations, Games, Installed, Updates) and the filter, all in the
// window's address.
//
// Discover leads with one featured listing, then a shelf per category; a
// category is its shelf alone, in full. Every listing is one card: its icon,
// its name, one line of what it does, and the one step it offers (Get,
// Update, Open). A card opens its page (`?open=`), full-bleed: the header with
// the main action, the facts strip, what it does, and for a package what it
// installs. Install keeps the package in the sandbox, then runs the install
// tool with the click as its approval, as the Installer does; an installed one
// is told by the packages installed (packages.ts).
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { keepPackage } from "@/app/os/actions";
import type { AppRow } from "@/lib/agent";
import { sizeOf } from "@/lib/files";
import { serviceHref } from "@/lib/gate";
import { Icons, type IconType } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import type { Listed } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { PACKAGES } from "../apps";
import { useOpenHref } from "../open";
import { packagesChanged, usePackages } from "../packages";
import { appKeyOf } from "../window";
import { REGISTRY } from "./registry";
import { SIGNS_IN, called, run, typesOf } from "./installer";

type Category = "apps" | "integrations" | "games";
type Show = "discover" | Category | "installed" | "updates";
const SHOWS: Show[] = ["discover", "apps", "integrations", "games", "installed", "updates"];

const CATEGORY: Record<Category, { title: string; line: string }> = {
  integrations: { title: "Integrations", line: "Services the agent can call, and their apps." },
  apps: { title: "Apps", line: "Built into your desktop, ready to open." },
  games: { title: "Games", line: "For a break between runs." },
};

/** An app built into the desktop, as the Store lists it. */
type BuiltIn = { href: string; name: string; Icon: IconType; category: Category; line: string; about: string };

const BUILT_IN: BuiltIn[] = [
  { href: "/notepad", name: "Notepad", Icon: Icons.Notepad, category: "apps", line: "The notes the agent writes for you.", about: "Every note the agent wrote, in plain text or markdown, kept in your sandbox. Read them here, copy them or download them. Ask the agent in any chat to write a new one." },
  { href: "/browser", name: "Browser", Icon: Icons.Web, category: "apps", line: "Web pages, in tabs.", about: "Any site in a window of its own, with tabs, back, forward and the address. In the Vasishta desktop app pages open right here; in a plain browser they open in a tab of that browser." },
  { href: "/gallery", name: "Gallery", Icon: Icons.FileImage, category: "apps", line: "Images and PDFs, at a glance.", about: "Every image and PDF in your sandbox as a library. Open one for pages, thumbnails, zoom and search, or drop new files on the window to add them." },
  { href: "/videos", name: "Videos", Icon: Icons.FileVideo, category: "apps", line: "Your videos, in one place.", about: "The videos in your sandbox and the ones chats played, with a player you control. Drop a video on the window to add it." },
  { href: "/memories", name: "Memories", Icon: Icons.Memory, category: "apps", line: "What the agent remembers about you.", about: "Facts, procedures and the pinned rule the agent keeps across chats. Read them, see how often each is used, and forget what should go." },
  { href: "/journey", name: "Timeline", Icon: Icons.Journey, category: "apps", line: "Your chats over time.", about: "Every chat on one axis, day by day, with the memories and documents that connect them." },
  { href: "/music", name: "Music", Icon: Icons.FileAudio, category: "apps", line: "Plays the audio a chat shares.", about: "An audio player with a queue of what played on this desktop." },
  { href: "/maps", name: "Maps", Icon: Icons.Map, category: "apps", line: "Places and routes.", about: "Search a place or a route like Amsterdam to Schiphol, and see the places chats showed you." },
  { href: "/youtube", name: "YouTube", Icon: Icons.Video, category: "apps", line: "Plays a video from its link.", about: "The YouTube player for videos and music a chat plays." },
  { href: "/documents", name: "Documents", Icon: Icons.FileText, category: "apps", line: "Word documents, page by page.", about: "A Word document the agent made or you added, read-only, as it prints: styles, tables, pictures, headers and footnotes." },
  { href: "/slides", name: "Slides", Icon: Icons.FileSlides, category: "apps", line: "PowerPoint decks, slide by slide.", about: "A PowerPoint deck the agent made or you added, read-only: layouts, pictures, tables and charts." },
  { href: "/excalidraw", name: "Excalidraw", Icon: Icons.FileSketch, category: "apps", line: "Sketch diagrams by hand.", about: "Diagrams, flowcharts and sketches on a canvas you can draw on." },
  { href: "/charts", name: "Charts", Icon: Icons.Chart, category: "apps", line: "Charts the agent draws from data.", about: "A chart from a JSON file of chart.js's own configuration, the agent's or yours: bars, lines, pies and every type chart.js draws. Right-click the file and choose Open with, Charts." },
  { href: "/vimeo", name: "Vimeo", Icon: Icons.Video, category: "apps", line: "Plays a Vimeo video from its link.", about: "The Vimeo player for videos a chat plays, with do-not-track on." },
  { href: "/spotify", name: "Spotify", Icon: Icons.FileAudio, category: "apps", line: "Plays a song or a playlist from Spotify.", about: "The Spotify player for tracks, albums, playlists and podcasts a chat plays." },
  { href: "/google-calendar", name: "Google Calendar", Icon: Icons.Schedule, category: "apps", line: "A Google calendar a chat shows.", about: "The calendars a chat shows, in Google's own read-only view by month, week or agenda." },
  { href: "/google-docs", name: "Google Docs", Icon: Icons.FileText, category: "apps", line: "A Google Doc a chat shows.", about: "A Google Doc a chat shows, in Google's own read-only view." },
  { href: "/google-sheets", name: "Google Sheets", Icon: Icons.FileSheet, category: "apps", line: "A Google Sheet a chat shows.", about: "A Google Sheet a chat shows, in Google's own read-only view, on the tab its link names." },
  { href: "/google-slides", name: "Google Slides", Icon: Icons.FileSlides, category: "apps", line: "A Google Slides deck a chat shows.", about: "A Google Slides deck a chat shows, in Google's own slide player." },
  { href: "/google-drive", name: "Google Drive", Icon: Icons.Folder, category: "apps", line: "A Drive file or folder a chat shows.", about: "A Drive file in Drive's own previewer, or a folder as its file list." },
  { href: "/terminal", name: "Terminal", Icon: Icons.Bash, category: "apps", line: "A shell in the sandbox.", about: "Run commands in the agent's sandbox." },
  { href: "/monitor", name: "System Monitor", Icon: Icons.Chart, category: "apps", line: "What is running right now.", about: "Chats, webhooks, timers and services, and how each one stands." },
  { href: "/tools", name: "Tools", Icon: Icons.Tools, category: "apps", line: "The agent's tools, run by hand.", about: "Install and uninstall services, call one, listen to one with a webhook, and run Bash or Python in the sandbox: the same tools the agent calls." },
  { href: "/benchmark", name: "Benchmark", Icon: Icons.Chart, category: "apps", line: "How models do at installing services.", about: "The install benchmark: every run's score and the cost of a run by model, then the tasks. A task's page says what it is, how it is graded, and how each model's runs did on every rule." },
  { href: "/chess", name: "Chess", Icon: Icons.Chess, category: "games", line: "A game against the engine.", about: "Classic chess against a built-in engine." },
  { href: "/sudoku", name: "Sudoku", Icon: Icons.Sudoku, category: "games", line: "Number puzzles, fresh each time.", about: "A new sudoku every game, with notes and checks." },
  { href: "/mario", name: "Mario", Icon: Icons.Game, category: "games", line: "A side-scrolling platformer.", about: "Run and jump through a few short levels." },
  { href: "/fuse", name: "Fuse", Icon: Icons.Game, category: "games", line: "A bomb maze.", about: "Lay bombs, break crates for power-ups, clear the critters and find the hatch." },
  { href: "/tic-tac-toe", name: "Tic Tac Toe", Icon: Icons.TicTacToe, category: "games", line: "Three in a row.", about: "The classic, against the computer." },
  { href: "/throttle", name: "Throttle", Icon: Icons.Bike, category: "games", line: "A street bike brawl.", about: "Race the pack through five roads, fight them off their bikes, dodge the traffic and stay ahead of the law." },
];

/** How a package stands against the packages installed. */
type Standing = "none" | "installed" | "update" | "busy";

/** A listing: a package, or an app built in. */
type Listing = { key: string; name: string; line: string; category: Category; pkg: Listed | null; app: BuiltIn | null };

/** The packages that come with Vasishta, by their brand's own spelling and one line of what they bring. */
const KNOWN: Record<string, { name: string; line: string }> = {
  github: { name: "GitHub", line: "Repositories and issues, for you and the agent." },
  raga: { name: "Raga", line: "Songs the agent writes, played here." },
  slack: { name: "Slack", line: "Channels and messages, for you and the agent." },
  tinyfish: { name: "TinyFish", line: "Web search and browsing for the agent." },
};
const titled = (name: string) => KNOWN[name]?.name ?? name.charAt(0).toUpperCase() + name.slice(1);
/** A package's one line: its known line, else its description's first clause without the name it starts with. */
const lineOf = (pkg: Listed) => {
  if (KNOWN[pkg.name]) return KNOWN[pkg.name]!.line;
  const text = pkg.description.replace(new RegExp(`^${pkg.name}:\\s*`, "i"), "");
  const first = text.split(/,|\.\s/)[0] ?? text;
  return first.charAt(0).toUpperCase() + first.slice(1);
};

export function StoreApp({ catalog }: { catalog: Listed[] }) {
  const search = useSearchParams();
  const go = useOpenHref();
  const asked = search?.get("show") as Show | null;
  const show: Show = asked && SHOWS.includes(asked) ? asked : "discover";
  const open = search?.get("open") ?? "";
  const q = (search?.get("q") ?? "").trim().toLowerCase();
  const installed = new Map(usePackages().map((row) => [row.name, row]));
  const [busy, setBusy] = useState<string | null>(null);
  // What this window installed or removed since the catalog was read, for a package with no app row to tell it.
  const [stood, setStood] = useState<Record<string, "none" | "installed">>({});
  const [problem, setProblem] = useState<{ name: string; message: string } | null>(null);

  const listings: Listing[] = [
    ...catalog.map((pkg) => ({ key: pkg.name, name: titled(pkg.name), line: lineOf(pkg), category: "integrations" as const, pkg, app: null })),
    ...BUILT_IN.map((app) => ({ key: app.href.slice(1), name: app.name, line: app.line, category: app.category, pkg: null, app })),
  ];

  /** This window's address, with a listing open or not. */
  const to = (opened: string) => {
    const next = new URLSearchParams(search?.toString());
    if (opened) next.set("open", opened);
    else next.delete("open");
    const query = next.toString();
    return query ? `/store?${query}` : "/store";
  };
  const standing = (pkg: Listed): Standing => {
    if (busy === pkg.name) return "busy";
    const row = installed.get(pkg.name);
    if (!row) return stood[pkg.name] ?? pkg.standing ?? "none";
    return row.version && row.version !== pkg.version ? "update" : "installed";
  };
  const install = async (pkg: Listed) => {
    if (busy) return;
    setBusy(pkg.name);
    setProblem(null);
    const keptIt = await keepPackage(pkg.name);
    const done = "path" in keptIt ? await run(keptIt.path, false).catch(() => null) : null;
    setBusy(null);
    if (!done?.installed) {
      const message = "message" in keptIt ? keptIt.message : (done?.message ?? done?.refusal ?? "cannot reach the agent. Is it running?");
      return setProblem({ name: pkg.name, message });
    }
    setStood((was) => ({ ...was, [pkg.name]: "installed" }));
    packagesChanged();
  };
  const uninstall = async (pkg: Listed) => {
    if (busy) return;
    setBusy(pkg.name);
    setProblem(null);
    const res = await called("uninstall", { reason: "Uninstall a package from the Store", names: [pkg.name] }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { removed?: boolean; message?: string | null; refusal?: string | null }[] | null;
    setBusy(null);
    const first = Array.isArray(body) ? body[0] : null;
    if (!first?.removed) return setProblem({ name: pkg.name, message: first?.message ?? first?.refusal ?? "cannot reach the agent. Is it running?" });
    setStood((was) => ({ ...was, [pkg.name]: "none" }));
    packagesChanged();
  };
  const openApp = (l: Listing) => go(l.app ? l.app.href : `/apps/${encodeURIComponent(l.pkg!.name)}`);

  /** The one step a listing offers: Get, Update, Open, or the install in flight. */
  const step = (l: Listing, big = false) => {
    const s = l.pkg ? standing(l.pkg) : "installed";
    const size = big ? "default" : "sm";
    if (s === "installed") {
      // A package with no app of its own (a service alone) has nothing to open: it is connected in Services.
      if (l.pkg && !l.pkg.app) {
        return (
          <Button size={size} variant="secondary" onClick={() => go(serviceHref(l.pkg!.name))} className={cn(!big && "rounded-full px-4")}>
            Settings
          </Button>
        );
      }
      return (
        <Button size={size} variant="secondary" onClick={() => openApp(l)} className={cn(!big && "rounded-full px-4")} aria-label={big ? undefined : `Open ${l.name}`}>
          Open
        </Button>
      );
    }
    return (
      <Button
        size={size}
        variant={big ? "default" : "secondary"}
        disabled={s === "busy" || (!!busy && busy !== l.pkg!.name)}
        onClick={() => void install(l.pkg!)}
        className={cn(!big && "rounded-full px-4")}
        aria-label={big ? undefined : `${s === "update" ? "Update" : "Get"} ${l.name}`}
      >
        {s === "busy" ? <Working className="size-3.5" /> : null}
        {s === "busy" ? "Installing…" : s === "update" ? "Update" : "Get"}
      </Button>
    );
  };

  const chosen = listings.find((l) => l.key === open) ?? null;
  if (chosen) {
    return (
      <Detail
        listing={chosen}
        back={to("")}
        step={step(chosen, true)}
        standing={chosen.pkg ? standing(chosen.pkg) : "installed"}
        row={chosen.pkg ? installed.get(chosen.pkg.name) : undefined}
        problem={chosen.pkg && problem?.name === chosen.pkg.name ? problem.message : null}
        onUninstall={chosen.pkg ? () => void uninstall(chosen.pkg!) : undefined}
        busy={!!busy}
        go={go}
      />
    );
  }

  const matches = (l: Listing) => !q || l.name.toLowerCase().includes(q) || l.line.toLowerCase().includes(q) || (l.pkg?.description.toLowerCase().includes(q) ?? false);
  const card = (l: Listing) => <Card key={l.key} listing={l} href={to(l.key)} step={step(l)} />;

  // A filter, or a place other than Discover, is one list.
  if (q || show !== "discover") {
    const listed = listings.filter(matches).filter((l) => {
      if (show === "installed") return !l.pkg || standing(l.pkg) !== "none";
      if (show === "updates") return !!l.pkg && standing(l.pkg) === "update";
      return show === "discover" || l.category === show;
    });
    const heading =
      show === "installed" ? "Installed" : show === "updates" ? "Updates" : show === "discover" ? "Results" : CATEGORY[show].title;
    const line = show === "installed" ? "Built-in apps and the packages you added." : show === "updates" ? "Packages with a newer version." : show === "discover" ? null : CATEGORY[show].line;
    return (
      <Shelf title={heading} line={q ? `${listed.length} for “${search?.get("q")}”` : line}>
        {listed.length ? (
          <Grid>{listed.map(card)}</Grid>
        ) : (
          <EmptyState
            title={show === "updates" ? "Everything is up to date" : "Nothing matches"}
            description={show === "updates" ? "A package with a newer version shows here." : "Try fewer words, or another place."}
          />
        )}
      </Shelf>
    );
  }

  const featured = listings.find((l) => l.pkg && standing(l.pkg) === "none") ?? listings.find((l) => l.key === "notepad")!;
  return (
    <div className="flex flex-col gap-10 p-6 max-md:p-4">
      <Featured listing={featured} href={to(featured.key)} step={step(featured, true)} />
      {(["integrations", "apps", "games"] as const).map((category) => {
        const all = listings.filter((l) => l.category === category);
        if (!all.length) return null;
        return (
          <Shelf
            key={category}
            title={CATEGORY[category].title}
            line={CATEGORY[category].line}
            more={all.length > 4 ? <Link href={`/store?show=${category}`} className="text-ui text-muted-foreground hover:text-foreground">See all {all.length}</Link> : null}
            flush
          >
            <Grid row>{all.map(card)}</Grid>
          </Shelf>
        );
      })}
    </div>
  );
}

function Shelf({ title, line, more, flush, children }: { title: string; line?: string | null; more?: ReactNode; flush?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn("flex flex-col gap-4", !flush && "p-6 max-md:p-4")}>
      <div className="flex items-end gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="type-h2">{title}</h2>
          {line ? <p className="text-ui text-muted-foreground">{line}</p> : null}
        </div>
        {more}
      </div>
      {children}
    </section>
  );
}

/** Square cards: wrapped in a grid on a category's page, one scrolling row on a Discover shelf, as app stores lay them out. */
function Grid({ row, children }: { row?: boolean; children: ReactNode }) {
  return row ? (
    <ul className="-mx-6 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-6 px-6 pt-1 pb-4 max-md:-mx-4 max-md:scroll-px-4 max-md:px-4 [&>li]:w-48 [&>li]:shrink-0 [&>li]:snap-start">
      {children}
    </ul>
  ) : (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-4">{children}</ul>
  );
}

/** A listing's icon: the built-in app's glyph, a package's own (apps.ts PACKAGES), or its brand mark, on one tile. */
function AppTile({ listing, size = "md" }: { listing: Listing; size?: "md" | "lg" | "xl" }) {
  const box = size === "xl" ? "size-20 rounded-[1.25rem] [&_svg]:size-10" : size === "lg" ? "size-16 rounded-2xl [&_svg]:size-8" : "size-12 rounded-xl [&_svg]:size-6";
  const Own = listing.app ? listing.app.Icon : PACKAGES[listing.pkg!.name];
  return (
    <span data-app-art data-app={listing.app ? appKeyOf(listing.app.href) : listing.pkg!.name.toLowerCase()} className={cn("grid shrink-0 place-items-center bg-secondary text-foreground shadow-raised", box)}>
      {Own ? <Own aria-hidden /> : <Mark slug={listing.pkg!.name} />}
    </span>
  );
}

/** One listing as a square card: the big icon, the name, its line, and its one step at the foot.
 *  The name is the link and covers the card; the step sits above it. */
function Card({ listing, href, step }: { listing: Listing; href: string; step: ReactNode }) {
  return (
    <li className="group/card relative flex min-w-0 flex-col items-center gap-4 rounded-xl bg-card px-4 pt-6 pb-4 text-center shadow-card ring-1 ring-border transition-[box-shadow] hover:ring-input">
      <span className="transition-transform duration-(--motion-2) ease-(--motion-ease) group-hover/card:scale-105 motion-reduce:transition-none">
        <AppTile listing={listing} size="lg" />
      </span>
      <span className="flex w-full min-w-0 flex-1 flex-col gap-1">
        <Link href={href} scroll={false} className="truncate text-ui font-medium outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring">
          {listing.name}
        </Link>
        <span className="line-clamp-2 text-ui text-balance text-muted-foreground">{listing.line}</span>
      </span>
      <span className="relative z-10">{step}</span>
    </li>
  );
}

/** Discover's lead: one listing, large, with its main action. */
function Featured({ listing, href, step }: { listing: Listing; href: string; step: ReactNode }) {
  return (
    <section aria-label="Featured" className="flex items-center gap-6 rounded-xl bg-card p-6 shadow-card ring-1 ring-border max-md:flex-col max-md:items-start max-md:gap-4 max-md:p-4">
      <AppTile listing={listing} size="xl" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-ui text-muted-foreground">{listing.pkg ? "Connect your tools." : "New on your desktop."}</p>
        <Link href={href} scroll={false} className="text-2xl hover:underline">
          {listing.name}
        </Link>
        <p className="max-w-xl text-ui text-muted-foreground">{listing.pkg ? lineOf(listing.pkg) : listing.app!.about}</p>
      </div>
      <div className="shrink-0">{step}</div>
    </section>
  );
}

/** A listing's page: back to the Store, the header with the main action, the facts, what it does, and what it installs. */
function Detail({
  listing,
  back,
  step,
  standing,
  row,
  problem,
  onUninstall,
  busy,
  go,
}: {
  listing: Listing;
  back: string;
  step: ReactNode;
  standing: Standing;
  row: AppRow | undefined;
  problem: string | null;
  onUninstall?: () => void;
  busy: boolean;
  go: (href: string) => void;
}) {
  const { pkg, app } = listing;
  const done = standing === "installed" || standing === "update";
  const signsIn = pkg?.service ? SIGNS_IN[pkg.service.auth] : undefined;
  const opens = app ? REGISTRY.find((r) => r.href === app.href)?.opens.filter((t) => !t.includes("/")) : pkg?.app?.opens;
  const facts: { label: string; value: ReactNode }[] = pkg
    ? [
        { label: "Version", value: pkg.version },
        { label: "Size", value: sizeOf(pkg.bytes) },
        { label: "Category", value: CATEGORY[listing.category].title },
        { label: "From", value: "Vasishta" },
      ]
    : [
        { label: "Status", value: "Built in" },
        { label: "Category", value: CATEGORY[listing.category].title },
        { label: "Size", value: "Nothing to download" },
        { label: "From", value: "Vasishta" },
      ];
  return (
    <div className="flex flex-col">
      <div className="flex h-12 shrink-0 items-center px-2 shadow-[inset_0_-1px_0_0_var(--border)]">
        <Button variant="ghost" size="sm" asChild className="text-muted-foreground">
          <Link href={back} scroll={false}>
            <Icons.ArrowLeft />
            Store
          </Link>
        </Button>
      </div>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-6 max-md:p-4">
        <header className="flex items-center gap-5 max-md:flex-col max-md:items-start">
          <AppTile listing={listing} size="xl" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="type-h1">{listing.name}</h2>
            <p className="text-ui text-muted-foreground">{listing.line}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {done && onUninstall ? (
              <Button variant="ghost" disabled={busy} onClick={onUninstall} className="text-muted-foreground">
                Uninstall
              </Button>
            ) : null}
            {step}
          </div>
        </header>
        <dl className="grid grid-cols-4 rounded-lg bg-card py-3 shadow-card ring-1 ring-border max-sm:grid-cols-2 max-sm:gap-y-3">
          {facts.map((f, n) => (
            <div key={f.label} className={cn("flex min-w-0 flex-col items-center gap-1 px-3 text-center", n > 0 && "sm:shadow-[inset_1px_0_0_0_var(--border)]")}>
              <dt className="text-xs text-muted-foreground">{f.label}</dt>
              <dd className="truncate text-ui font-medium tabular-nums">{f.value}</dd>
            </div>
          ))}
        </dl>
        {standing === "busy" ? (
          <p className="flex items-center gap-2 text-ui text-muted-foreground" aria-live="polite">
            <Working className="size-3.5" />
            {row ? "Updating" : "Installing"} {listing.name}: checking every file, then writing its service and app.
          </p>
        ) : null}
        {problem ? (
          <p role="alert" className="rounded-lg bg-danger/10 px-4 py-3 font-mono text-xs leading-5 break-words text-foreground">
            {problem}
          </p>
        ) : null}
        <section aria-labelledby="store-about" className="flex flex-col gap-2">
          <h3 id="store-about" className="type-h3">
            About
          </h3>
          <p className="text-ui leading-6 text-muted-foreground">{pkg ? pkg.description : app!.about}</p>
          {standing === "update" && row?.version ? <p className="text-ui text-muted-foreground">You have version {row.version}.</p> : null}
        </section>
        {pkg ? (
          <section aria-labelledby="store-installs" className="flex flex-col gap-3">
            <h3 id="store-installs" className="type-h3">
              What it installs
            </h3>
            <ul className="overflow-hidden rounded-lg bg-card shadow-card ring-1 ring-border">
              {pkg.service ? (
                <Bring
                  Icon={Icons.Services}
                  title="A service the agent can call"
                  line={[signsIn ? `Signs in with ${signsIn}` : "Needs no sign-in", `${pkg.service.documents.toLocaleString("en")} documents the agent can search`].join(" · ")}
                  action={
                    done && signsIn ? (
                      <Button variant="outline" size="sm" onClick={() => go(serviceHref(pkg.name))}>
                        Connect
                      </Button>
                    ) : null
                  }
                />
              ) : null}
              {pkg.app ? (
                <Bring Icon={Icons.Window} title="An app on your desktop" line={`Opens ${typesOf(pkg.app.opens)}. Runs sandboxed, seeing only what you open in it.`} />
              ) : null}
            </ul>
            <p className="text-xs text-muted-foreground">Every file is checked against its digest before anything is written.</p>
          </section>
        ) : null}
        {opens?.length ? (
          <section aria-labelledby="store-opens" className="flex flex-col gap-3">
            <h3 id="store-opens" className="type-h3">
              Opens
            </h3>
            <ul className="flex flex-wrap gap-2">
              {opens.map((t) => (
                <li key={t} className="rounded-full bg-secondary px-2 py-1 font-mono text-xs text-muted-foreground">
                  {t.includes(".") && !t.startsWith(".") ? t : `.${t}`}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function Bring({ Icon, title, line, action }: { Icon: IconType; title: string; line: string; action?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3 not-first:shadow-[inset_0_1px_0_0_var(--border)]">
      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground [&_svg]:size-4">
        <Icon />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-ui font-medium">{title}</span>
        <span className="text-ui text-muted-foreground">{line}</span>
      </span>
      {action}
    </li>
  );
}
