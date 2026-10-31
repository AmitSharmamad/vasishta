// The welcome leaf. First the promise: the thesis beside a run playing itself
// in the console's own parts, over the rings turning behind it, and one way
// in. Then how it works: the anatomy of a Unix agent (the stack or the same
// layers as rings), and the nine principles, top down through the anatomy.
// Nothing here is read from the agent: this leaf depicts the architecture,
// it does not report on it.
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { COOKIE } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { CLAIMS } from "@/components/vasishta/home/claims";
import { Anatomy } from "@/components/vasishta/home/anatomy";
import { Field } from "@/components/vasishta/home/field";
import { LiveRun } from "@/components/vasishta/home/live-run";
import "@/components/vasishta/home/landing.css";

export const metadata: Metadata = {
  title: "Vasishta",
  description:
    "Unix philosophy for agents: a finite system of fixed protocols, kernel syscalls and human-held doors, with one free variable, the model.",
};

const pad = (n: number) => String(n).padStart(2, "0");

/** What it promises, in three lines a visitor can hold. */
const PROMISES = [
  { title: "Reads before it calls", line: "Every service is documentation it searches and cites." },
  { title: "Never sees a secret", line: "Credentials go on the wire without passing the model." },
  { title: "Asks before it acts", line: "Every door to the world has a person at it." },
];

/** Where the sign-in returns the visitor: the page the proxy turned them away
 *  from, else a new chat. Only a path on this site. */
function back(next: string | string[] | undefined): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/chat/new";
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const signedIn = (await cookies()).has(COOKIE);
  const signIn = `/login?next=${encodeURIComponent(back((await searchParams).next))}`;
  const way = signedIn ? "/chat/new" : signIn;
  const wayLabel = signedIn ? "Open the console" : "Sign in";
  return (
    <Page className="overflow-x-clip">
      <PageHeader
        title="Vasishta"
        actions={
          signedIn ? null : (
            <Button asChild size="sm" variant="ghost">
              <Link href={signIn}>Sign in</Link>
            </Button>
          )
        }
      />
      <PageBody>
        {/* ── the promise ── */}
        <section
          aria-labelledby="home-thesis"
          className="grid items-center gap-12 pt-6 pb-16 md:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,500px)] lg:gap-16 lg:pb-24"
        >
          <div>
            <p className="landing-in text-ui text-muted-foreground">An agent built like Unix.</p>
            <h2
              id="home-thesis"
              className="landing-in mt-4 max-w-[16ch] font-display text-[40px] leading-[1.05] font-semibold tracking-[-0.035em] text-balance text-foreground sm:text-[56px]"
              style={{ animationDelay: "80ms" }}
            >
              Unix philosophy for agents.
            </h2>
            <p
              className="landing-in mt-6 max-w-[46ch] text-read leading-7 text-muted-foreground"
              style={{ animationDelay: "160ms" }}
            >
              One free variable, the model. Everything it touches is finite: fixed protocols, its own syscalls, and a
              person at every door to the world.
            </p>
            <div className="landing-in mt-8 flex flex-wrap items-center gap-3" style={{ animationDelay: "240ms" }}>
              <Button asChild>
                <Link href={way} prefetch={false}>
                  {wayLabel}
                </Link>
              </Button>
              <Button asChild variant="ghost" className="text-muted-foreground">
                <Link href="#how">
                  How it works <Icons.ArrowDown aria-hidden />
                </Link>
              </Button>
            </div>
            <ul className="landing-in mt-14 grid gap-6 sm:grid-cols-3 lg:gap-8" style={{ animationDelay: "320ms" }}>
              {PROMISES.map((p) => (
                <li key={p.title}>
                  <p className="text-ui font-medium text-foreground">{p.title}</p>
                  <p className="mt-1 text-ui leading-5 text-muted-foreground">{p.line}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="relative">
            <Field className="field-fade pointer-events-none absolute top-1/2 left-1/2 size-[820px] -translate-x-1/2 -translate-y-1/2 max-lg:hidden" />
            <div className="landing-in relative" style={{ animationDelay: "200ms" }}>
              <LiveRun />
            </div>
          </div>
        </section>

        {/* ── how it works: the anatomy ── */}
        <section id="how" aria-labelledby="home-how" className="scroll-mt-24 py-16 lg:py-24">
          <div className="mb-10 max-w-[60ch]">
            <h2 id="home-how" className="font-display text-2xl leading-8 font-semibold tracking-[-0.02em] text-foreground">
              How it works
            </h2>
            <p className="mt-3 text-read leading-6 text-muted-foreground">
              Inside, the model and its kernel are free: pointers, memory, spawn, timers. Every way out is a protocol,
              and every protocol has a person at it.
            </p>
          </div>
          <Anatomy />
        </section>

        {/* ── the principles ── */}
        <section aria-labelledby="home-principles" className="pb-16 lg:pb-24">
          <div className="mb-10 max-w-[60ch]">
            <h2 id="home-principles" className="font-display text-2xl leading-8 font-semibold tracking-[-0.02em] text-foreground">
              Nine principles
            </h2>
            <p className="mt-3 text-read leading-6 text-muted-foreground">Top down through the anatomy, each one read off the code.</p>
          </div>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CLAIMS.map((claim, i) => (
              <li
                key={claim.id}
                id={claim.id}
                aria-labelledby={`${claim.id}-title`}
                className="flex scroll-mt-24 flex-col rounded-xl border border-border bg-card p-5 shadow-card"
              >
                <span className="text-xs text-faint tabular-nums">{pad(i + 1)}</span>
                <h3 id={`${claim.id}-title`} className="mt-2 font-display text-read leading-6 font-semibold text-balance text-foreground">
                  {claim.title}
                </h3>
                <p className="mt-2 text-ui leading-5 text-muted-foreground">{claim.body}</p>
                <ul className="mt-auto flex flex-col gap-1.5 pt-5">
                  {claim.mechanism.map((line) => (
                    <li key={line} className="rounded-md bg-inset/60 px-2.5 py-1.5 font-mono text-xs leading-5 break-words text-muted-foreground">
                      {line}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>

        {/* ── close ── */}
        <section aria-labelledby="home-close" className="flex flex-col items-center gap-4 pb-8 text-center">
          <h2 id="home-close" className="font-display text-2xl leading-8 font-semibold tracking-[-0.02em] text-foreground">
            See it work.
          </h2>
          <p className="text-read text-muted-foreground">Sign in and ask for something real.</p>
          <Button asChild className="mt-2">
            <Link href={way} prefetch={false}>
              {wayLabel}
            </Link>
          </Button>
        </section>
      </PageBody>
    </Page>
  );
}
