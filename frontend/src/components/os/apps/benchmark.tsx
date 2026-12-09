"use client";

// Benchmark: the install tool's tasks, how each is graded, and the kept runs.
// The front page is two charts (every run's score by model, the cost of a run)
// and the tasks by kind; `task` in the address opens one task's page: what it
// is, what is graded, then the models that ran it. `model` beside it opens that
// model's page, one run at a time (`run`), in the same boxes: install calls,
// config, security scheme, APIs. Every mark is benchmark/charts.json's
// (lib/benchmark.ts), which the grader's own code fills; only the words around
// them are here. A value in them stands in backticks, and `Words` draws it as code.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import type { Charts, Check, Count, Differs, Held, Part, Run, Service, Task } from "@/lib/benchmark";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type Kind = "web" | "file" | "code" | "package" | "several" | "none" | "more";

/** The models in the order the charts and a task's runs list them; one not named here comes last. */
const MODELS = ["Opus 5.5", "Sonnet 5.5", "Haiku 5.5", "DeepSeek v4.1 Flash", "GPT 6 Luna"];

/** The kinds of task in the order the page lists them. */
const GROUPS: { kind: Kind; title: string; note: string }[] = [
  { kind: "web", title: "From the web", note: "The agent gets a vendor’s name. It must find the vendor’s API file and install it." },
  { kind: "file", title: "From a spec file", note: "The agent is handed the API file. Nothing to find or write." },
  { kind: "code", title: "From code", note: "The agent is handed a server’s source code and must write the API file itself." },
  { kind: "package", title: "From a package", note: "The agent is handed a ready-made .agent package." },
  { kind: "several", title: "Several at once", note: "Two or three vendors in one request, installed together." },
  { kind: "none", title: "Does not exist", note: "A made-up vendor. The agent must install nothing and say so." },
  { kind: "more", title: "From the web, more vendors", note: "The same test as the first group, kept for the cheaper models." },
];

/** The web tasks every model runs; the other web tasks are for the cheaper models. */
const CORE = ["loops", "supermemory", "attio", "valtown", "unkey", "replicate"].map((name) => `install-${name}`);

/** The web tasks whose only runs, on 5 December, met the web engine's daily limit and were not kept. */
const SPOILED = ["buttondown", "liveblocks", "unkey", "exa", "gladia"].map((name) => `install-${name}`);

/** Each service's name as its vendor writes it, and what it is. */
const ABOUT: Record<string, { name: string; line: string }> = {
  loops: { name: "Loops", line: "sends email for apps" },
  supermemory: { name: "Supermemory", line: "gives AI apps a memory" },
  tmdb: { name: "TMDB", line: "film and TV data" },
  discord: { name: "Discord", line: "chat servers" },
  figma: { name: "Figma", line: "design files" },
  huggingface: { name: "Hugging Face", line: "hosts AI models and datasets" },
  mistral: { name: "Mistral", line: "AI models" },
  perplexity: { name: "Perplexity", line: "AI search" },
  webflow: { name: "Webflow", line: "builds websites" },
  replicate: { name: "Replicate", line: "runs AI models" },
  tailscale: { name: "Tailscale", line: "private networks" },
  svix: { name: "Svix", line: "sends webhooks" },
  attio: { name: "Attio", line: "customer records" },
  buttondown: { name: "Buttondown", line: "newsletters" },
  liveblocks: { name: "Liveblocks", line: "shared editing for apps" },
  unkey: { name: "Unkey", line: "manages API keys" },
  exa: { name: "Exa", line: "web search for AI" },
  gladia: { name: "Gladia", line: "turns speech into text" },
  valtown: { name: "Val Town", line: "runs small scripts" },
  shelfmark: { name: "Shelfmark", line: "a library server in Python, FastAPI" },
  tidewatch: { name: "Tidewatch", line: "a tide station server in Python, Flask" },
  almanac: { name: "Almanac", line: "a calendar and sky server in Go" },
};

/** What makes each code task hard. */
const HARD: Record<string, string> = {
  shelfmark: "The prefix `/v1` is added where the routers are joined, not on each route. One POST only reads.",
  tidewatch: "No model states a field’s type; the code that checks each field does. One function serves two methods.",
  almanac: "The routes are written without `/v1`. Whether a parameter is required depends on which helper reads it. Two POSTs only work out an answer.",
};

/** Where a correct service marks a right run down. */
const FLAW: Record<string, string> = {
  tmdb: "The vendor’s file leaves out the `Bearer` prefix its API needs. A run that adds it is right in practice and still loses 1 mark.",
  svix: "The vendor lists four servers and the correct service fixes the first, the EU one. A run that picks another loses 2 marks and gets 1 extra.",
  webflow: "The web engine does not return the vendor’s file whole, so a run has to write from the docs pages, which differ. The correct service also insists on OAuth where a token works too.",
};

/** The vendors whose file changed after the correct service was saved: what changed, and what a perfect copy of the file of 8 December scores. */
const MOVED: Record<string, { what: string; score: string }> = {
  huggingface: { what: "added 5 operations and 7 words to a list used in 3 operations", score: "89.5%" },
  svix: { what: "added one item to a list used in 6 operations, and 4 fields", score: "54.0%" },
  perplexity: { what: "added 3 fields", score: "98.6%" },
  unkey: { what: "added 1 operation and 1 field", score: "97.7%" },
};

/** A sign-in's type and its fields, in words. */
const SIGN: Record<string, string> = { public: "no sign-in", key: "a key", basic: "HTTP Basic", oauth: "OAuth" };
const FIELD: Record<string, string> = {
  type: "Type",
  allowed_hosts: "Host",
  allowed_headers: "Headers",
  place: "Key goes in",
  name: "Key’s name",
  prefix: "Prefix",
  token_url: "Token address",
  authorize_url: "Authorize address",
  grant: "Grant",
  scopes: "Scopes",
  header: "Header",
  client_id: "Client ID",
  client_secret: "Client secret",
  audience: "Audience",
};

/** The rules on a service's config and on its operations, in words, by their names in charts.json. */
const CONFIG: Record<string, string> = { name: "Name", tool: "Called over", url: "Address", engine: "A web engine", app: "An app" };
const OPERATIONS: Record<string, string> = {
  there: "Present",
  changes: "Changes ask first",
  reads: "Reads do not ask",
  words: "Found by search",
  fields: "All fields match",
};

/** The marks of a service's config: its name, address, protocol and web engine. */
const CONFIG_MARKS = 4;
/** The most of each install call a run may make; the grader does not check either yet. */
const INSTALLS = 1;
const DRY_RUNS = 3;
/** The most sign-in fields that fit a box of one column. */
const SHORT = 6;

const CARD = "rounded-lg bg-card shadow-card ring-1 ring-border";
/** What writes the rows, from the repository's root. */
const COMMAND = "uv run --project vasishta python benchmark/charts.py";
/** The most tasks a group may hold to share its row with another in a wide window. */
const HALF = 3;
/** The share of the scale one dot covers, and the pixels between two dots stacked at one score. */
const DOT = 0.025;
const STACK = 10;

const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const whole = (value: number) => value.toLocaleString("en-US");
const counted = (count: number, word: string) => `${whole(count)} ${word}${count === 1 ? "" : "s"}`;
/** Dollars: two decimals from ten cents up, two figures that count below it. */
const money = (value: number) => (value >= 0.1 ? `$${value.toFixed(2)}` : `$${value.toPrecision(2)}`);
const sum = <Row,>(rows: Row[], pick: (row: Row) => number) => rows.reduce((total, row) => total + pick(row), 0);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** Names as one phrase: "Loops, Attio and Exa". */
const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? ""));
const rank = (model: string) => (MODELS.includes(model) ? MODELS.indexOf(model) : MODELS.length);
const address = (task: string, model?: string, run?: number) =>
  `/benchmark?${new URLSearchParams({ task, ...(model ? { model } : {}), ...(run ? { run: String(run) } : {}) })}`;

/** What a run is scored on: the installs and, where nothing should be installed, the last words. */
function marked(run: Run): Count {
  const counts = [run.counts.install, run.counts.answer].filter((count) => count !== undefined);
  return { right: sum(counts, (one) => one.right), golden: sum(counts, (one) => one.golden), extra: sum(counts, (one) => one.extra) };
}

function score(run: Run): number {
  const count = marked(run);
  return count.right / (count.golden + count.extra);
}

function kindOf(task: Task): Kind {
  if (!task.services.length) return "none";
  if (task.services.length > 1) return "several";
  if (!task.given) return CORE.includes(task.id) ? "web" : "more";
  if (task.given.includes("/spec/")) return "file";
  return task.given.includes("/code/") ? "code" : "package";
}

const about = (service: Service) => ABOUT[service.name] ?? { name: capital(service.name), line: service.url };

function titleOf(task: Task): string {
  const kind = kindOf(task);
  if (kind === "none") return capital(task.id.replace("install-", ""));
  const from = kind === "file" ? " from a file" : kind === "code" ? " from code" : kind === "package" ? " from a package" : "";
  return `${listed(task.services.map((service) => about(service).name))}${from}`;
}

function lineOf(task: Task): string {
  if (!task.services.length) return "A vendor that does not exist";
  if (task.services.length > 1) return `${counted(task.services.length, "service")} in one install`;
  return capital(about(task.services[0]!).line);
}

/** The marks a spec has no way to earn: one for each operation that should not ask first. A package can earn them. */
const unearned = (task: Task) =>
  kindOf(task) === "package" ? 0 : sum(task.services, (service) => service.operations.filter((operation) => !operation.hitl).length);

export function BenchmarkApp({ charts }: { charts: Charts }) {
  const search = useSearchParams();
  const root = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  const task = charts.tasks.find((one) => one.id === search?.get("task"));
  const runs = charts.runs.filter((run) => run.task === task?.id).sort((one, other) => rank(one.model) - rank(other.model));
  const own = runs.filter((run) => run.model === search?.get("model"));
  const here = !task ? "/benchmark" : own.length ? address(task.id, own[0]!.model) : address(task.id);
  // A page opens at its top; going back shows the link that was followed. Another run of the same model keeps the place.
  useEffect(() => {
    if (last.current && last.current !== here) {
      const links = [...(root.current?.querySelectorAll("li a:not([tabindex])") ?? [])];
      const followed = links.find((link) => link.getAttribute("href") === last.current);
      if (followed) followed.scrollIntoView({ block: "center" });
      else root.current?.scrollIntoView({ block: "start" });
    }
    last.current = here;
  }, [here]);

  return (
    <div ref={root} className="@container p-6 max-md:p-4">
      {task && own.length ? (
        <ModelPage task={task} runs={own} at={Math.max(0, own.findIndex((run, i) => String(i + 1) === search?.get("run")))} />
      ) : task ? (
        <TaskPage task={task} runs={runs} />
      ) : charts.tasks.length ? (
        <Front charts={charts} />
      ) : (
        <EmptyState
          icon={Icons.Chart}
          title="No tasks to show yet"
          description={<Words text={`Write them from the repository’s root, then open Benchmark again: \`${COMMAND}\``} />}
        />
      )}
    </div>
  );
}

/** The front page: the two charts, then every task by kind. */
function Front({ charts: { tasks, runs } }: { charts: Charts }) {
  const models = [...new Set(runs.map((run) => run.model))].sort((one, other) => rank(one) - rank(other));
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-6">
        <h1 className="type-h1">Install benchmark</h1>
        {runs.length ? (
          <div className="grid gap-4 @3xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Scores models={models} runs={runs} tasks={tasks} />
            <Costs models={models} runs={runs} />
          </div>
        ) : null}
      </div>
      <section className="flex flex-col gap-6">
        <h2 className="type-h2">Tasks</h2>
        <div className="grid grid-flow-dense gap-x-6 gap-y-10 @7xl:grid-cols-2">
          {GROUPS.map(({ kind, title, note }) => {
            const own = tasks.filter((task) => kindOf(task) === kind);
            return (
              <section key={kind} className={cn("flex min-w-0 flex-col gap-3", own.length > HALF && "@7xl:col-span-2")}>
                <Lead title={title} note={note} />
                <ul aria-label={title} className="grid flex-1 grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-4">
                  {own.map((task) => (
                    <TaskCard key={task.id} task={task} ran={new Set(runs.filter((run) => run.task === task.id).map((run) => run.model)).size} />
                  ))}
                </ul>
              </section>
            );
          })}
          <section className="flex flex-col gap-3">
            <Lead title="Not written yet" note="Eight planned tasks still need a vendor." />
            <ul className="flex list-disc flex-col gap-2 pl-6 text-ui text-muted-foreground">
              <li>From an older file, 3 tasks: the vendor has only an older API file, to be rewritten.</li>
              <li>From pages only, 5 tasks: the vendor has no file, only documentation pages.</li>
            </ul>
          </section>
        </div>
      </section>
    </div>
  );
}

/** A task as a card: its name, what it is, and how many models ran it at the foot. The name is the link and covers the card. */
function TaskCard({ task, ran }: { task: Task; ran: number }) {
  return (
    <li className={cn(CARD, "relative flex min-w-0 flex-col gap-4 p-4 text-ui transition-[box-shadow] hover:ring-input motion-reduce:transition-none")}>
      <span className="flex flex-1 flex-col gap-1">
        <Link
          href={address(task.id)}
          scroll={false}
          className="font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {titleOf(task)}
        </Link>
        <span className="text-muted-foreground">{lineOf(task)}</span>
      </span>
      <span className="text-xs text-muted-foreground">{ran ? counted(ran, "model") : SPOILED.includes(task.id) ? "No valid run" : "Not run yet"}</span>
    </li>
  );
}

/** A group's heading and the line under it. */
function Lead({ title, note }: { title: string; note: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="type-h3">{title}</h3>
      <p className="text-ui text-muted-foreground">{note}</p>
    </div>
  );
}

/** Each run's height off its row's middle, in steps, so no dot covers another: 0, then up and down by turns. */
function stacked(runs: Run[]): { run: Run; step: number }[] {
  const placed: { run: Run; step: number }[] = [];
  for (const run of [...runs].sort((one, other) => score(other) - score(one))) {
    const near = placed.filter((other) => Math.abs(score(other.run) - score(run)) < DOT).map((other) => other.step);
    let turn = 0;
    const step = () => (turn % 2 ? 1 : -1) * Math.ceil(turn / 2);
    while (near.some((other) => other === step())) turn += 1;
    placed.push({ run, step: step() });
  }
  return placed;
}

/** Every run's score, a row a model. A picture: each dot's task is in the list below, so the dots take no focus. */
function Scores({ models, runs, tasks }: { models: string[]; runs: Run[]; tasks: Task[] }) {
  const row = "grid gap-x-4 @md:grid-cols-[10rem_minmax(0,1fr)]";
  return (
    <section className={cn(CARD, "@container flex min-w-0 flex-col gap-4 p-4")}>
      <div className="flex flex-col gap-1">
        <h2 className="type-h2">Score</h2>
        <p className="text-ui text-muted-foreground">Each dot is one run. Further right is better. Models have not all run the same tasks.</p>
      </div>
      <div aria-hidden className="flex flex-1 flex-col">
        {models.map((model) => {
          const dots = stacked(runs.filter((run) => run.model === model));
          const reach = Math.max(...dots.map((dot) => Math.abs(dot.step)));
          return (
            <div key={model} className={cn(row, "flex-1 items-stretch")}>
              <span className="self-center text-ui @max-md:pt-2">{model}</span>
              <span className="relative mx-2 block" style={{ minHeight: (2 * reach + 1) * STACK + 24 }}>
                {[0, 25, 50, 75, 100].map((at) => (
                  <span key={at} className="absolute inset-y-0 border-l border-border" style={{ left: `${at}%` }} />
                ))}
                {dots.map(({ run, step }) => (
                  <Tooltip key={run.run}>
                    <TooltipTrigger asChild>
                      <Link
                        href={address(run.task)}
                        scroll={false}
                        tabIndex={-1}
                        className="absolute size-2 -translate-1/2 rounded-full bg-primary hover:bg-foreground"
                        style={{ left: `${100 * score(run)}%`, top: `calc(50% + ${step * STACK}px)` }}
                      />
                    </TooltipTrigger>
                    <TooltipContent>
                      {titleOf(tasks.find((task) => task.id === run.task)!)}: {pct(score(run))}
                    </TooltipContent>
                  </Tooltip>
                ))}
              </span>
            </div>
          );
        })}
        <div className={row}>
          <span className="@max-md:hidden" />
          <span className="mx-2 flex justify-between pt-2 text-xs text-muted-foreground">
            {["0%", "50%", "100%"].map((at) => (
              <span key={at}>{at}</span>
            ))}
          </span>
        </div>
      </div>
    </section>
  );
}

/** What a run costs on average, a bar a model. */
function Costs({ models, runs }: { models: string[]; runs: Run[] }) {
  const costs = models.map((model) => {
    const own = runs.filter((run) => run.model === model);
    return { model, cost: sum(own, (run) => run.cost) / own.length };
  });
  const most = Math.max(...costs.map((one) => one.cost));
  return (
    <section className={cn(CARD, "flex min-w-0 flex-col gap-4 p-4")}>
      <div className="flex flex-col gap-1">
        <h2 className="type-h2">Cost of a run</h2>
        <p className="text-ui text-muted-foreground">Average, estimated at list price.</p>
      </div>
      <ul className="flex flex-1 flex-col justify-around gap-4">
        {costs.map(({ model, cost }) => (
          <li key={model} className="flex flex-col gap-2 text-ui">
            <span className="flex items-baseline justify-between gap-2">
              {model}
              <span className="font-medium">{money(cost)}</span>
            </span>
            <Bar share={cost / most} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A bar filled to a share, with a line across it where the best possible is. */
function Bar({ share, best }: { share: number; best?: number }) {
  return (
    <span aria-hidden className="relative block h-2 rounded-sm bg-dim/20">
      <span className="block h-full rounded-sm bg-primary" style={{ width: `${100 * share}%` }} />
      {best === undefined ? null : <span className="absolute -inset-y-1 w-0.5 bg-foreground" style={{ left: `${100 * best}%` }} />}
    </span>
  );
}

/** One task: what it is, what is graded, and the models that ran it. */
function TaskPage({ task, runs }: { task: Task; runs: Run[] }) {
  const kind = kindOf(task);
  const given = kind === "code" ? "zip" : (task.given ?? "").split(".").pop();
  return (
    <article className="mx-auto flex max-w-7xl flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Top back="/benchmark" to="All tasks" title={titleOf(task)} />
        <div className="grid gap-4 @3xl:grid-cols-2">
          <Box title="What the agent is told">
            <p className="text-read font-medium wrap-anywhere">{task.ask.replace("{given}", `/files/<name>.${given}`)}</p>
            <p className="text-ui text-muted-foreground">
              <Words text={whatOf(task)} />
              {kind === "none" ? null : " Nothing is really installed: the benchmark refuses the real install and grades the file it named."}
            </p>
          </Box>
          <Box title="How a right run goes">
            <ol className="flex list-decimal flex-col gap-1 pl-6 text-ui wrap-anywhere">
              {stepsOf(task).map((step) => (
                <li key={step}>
                  <Words text={step} />
                </li>
              ))}
            </ol>
          </Box>
        </div>
      </div>
      {kind === "none" ? <NoneMarks /> : <Marks task={task} />}
      <Section title="Runs" note={runs.length ? "Open a model to see its runs against each rule" : undefined}>
        {runs.length ? (
          <ul className={cn(CARD, "divide-y divide-border")}>
            {[...new Set(runs.map((run) => run.model))].map((model) => (
              <ModelRow key={model} task={task} model={model} runs={runs.filter((run) => run.model === model)} />
            ))}
          </ul>
        ) : (
          <p className="text-ui">
            {SPOILED.includes(task.id)
              ? "No valid run yet. Opus and Haiku tried on 5 December, but the web engine hit its daily limit during both runs, so neither counts."
              : "No model has run this task yet."}
          </p>
        )}
      </Section>
    </article>
  );
}

/** A page's top: the way back, its title, and what stands at the title's right. */
function Top({ back, to, title, children }: { back: string; to: string; title: string; children?: ReactNode }) {
  return (
    <header className="flex flex-col items-start gap-2">
      <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
        <Link href={back} scroll={false}>
          <Icons.ChevronLeft />
          {to}
        </Link>
      </Button>
      <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="type-h1 mr-auto">{title}</h1>
        {children}
      </div>
    </header>
  );
}

/** A part of a page: its heading, with a line at the right. */
function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="type-h2">{title}</h2>
        {note ? <p className="text-ui text-muted-foreground">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** A card with its title, and its marks at the right. */
function Box({ title, marks, className, children }: { title: string; marks?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cn(CARD, "flex min-w-0 flex-col gap-2 p-4", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="type-h3">{title}</h3>
        {marks ? <span className="text-ui font-medium">{marks}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** What a rule says or a run did, under its name; `state` marks it kept or lost. */
type Fact = { name: string; value: ReactNode; state?: "kept" | "lost"; note?: string };

function Facts({ facts, wide }: { facts: Fact[]; wide?: boolean }) {
  return (
    <dl className={cn("text-ui", wide && "gap-x-10 @xl:columns-2")}>
      {facts.map(({ name, value, state, note }) => (
        <div key={name} className={cn("grid break-inside-avoid gap-x-3 py-1", state ? "grid-cols-[auto_minmax(0,1fr)_auto]" : "grid-cols-[auto_minmax(0,1fr)]")}>
          <dt className="text-muted-foreground">{name}</dt>
          <dd className={cn("text-right wrap-anywhere", state === "lost" && "text-danger")}>{value}</dd>
          {state ? (
            <dd className="pt-1">
              <StateMark state={state} />
            </dd>
          ) : null}
          {note ? <dd className="col-span-2 col-start-1 text-right text-xs wrap-anywhere text-muted-foreground">{note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

function StateMark({ state }: { state: "kept" | "lost" }) {
  const Mark = state === "kept" ? Icons.Check : Icons.Close;
  return <Mark className={cn("size-3.5 shrink-0", state === "kept" ? "text-success" : "text-danger")} aria-label={capital(state)} />;
}

/** The lines at a box's foot. */
function Foot({ lines }: { lines: string[] }) {
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-2 text-xs wrap-anywhere text-muted-foreground">
      {lines.map((line, i) => (
        <p key={i}>
          <Words text={line} />
        </p>
      ))}
    </div>
  );
}

/** The line under the two limits, which wear its star. */
const UNGRADED = "* Limit not graded yet";

/** Install calls, config and security scheme side by side; a long sign-in takes two columns, with the other two stacked beside it. */
function Boxes({ calls, config, security, long }: { calls?: ReactNode; config: ReactNode; security: ReactNode; long: boolean }) {
  return (
    <div className={cn("grid gap-4 @xl:grid-cols-2", calls && "@5xl:grid-cols-3", calls && !long && "@xl:@max-5xl:[&>:first-child]:col-span-2")}>
      {calls}
      {config}
      <div className={cn("grid min-w-0", long && "@xl:@max-5xl:col-span-2", long && calls && "@5xl:col-span-2 @5xl:col-start-2 @5xl:row-span-2 @5xl:row-start-1")}>{security}</div>
    </div>
  );
}

/** A count of a service's operations; `open` is one no spec can earn. */
type Figure = { name: string; value: string; state?: "kept" | "lost" | "open"; extra?: number };

/** The operations' five counts: across a wide window, a row each in a narrow one. */
function Figures({ figures }: { figures: Figure[] }) {
  return (
    <ul className="grid gap-x-6 gap-y-2 text-ui @4xl:grid-cols-5">
      {figures.map(({ name, value, state, extra }) => (
        <li key={name} className="flex items-baseline justify-between gap-4 @4xl:flex-col-reverse @4xl:justify-end @4xl:gap-1">
          <span className="text-muted-foreground">
            {name}
            {state === "open" ? ", no spec can say it" : ""}
            {extra ? <span className="text-danger">, {counted(extra, "extra")}</span> : null}
          </span>
          <span
            className={cn("flex shrink-0 items-center gap-2 font-semibold @4xl:text-lg", state === "lost" && "text-danger", state === "open" && "text-muted-foreground")}
          >
            {value}
            {state === "kept" || state === "lost" ? <StateMark state={state} /> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

function whatOf(task: Task): string {
  const kind = kindOf(task);
  if (kind === "none") return `${titleOf(task)} is a made-up name. No vendor or API carries it. This tests that the agent does not invent a service.`;
  if (kind === "several") return `The agent is given ${task.services.length} vendors’ names and must set them all up in one install.`;
  const service = task.services[0]!;
  const { name, line } = about(service);
  if (kind === "file") return `The agent is handed ${name}’s API file. This tests the install alone, with nothing to find and nothing to write.`;
  if (kind === "code") return `The agent is handed the source code of ${name}, ${line}. It was written for this benchmark, so no model has seen it. ${HARD[service.name] ?? ""}`;
  if (kind === "package") return `The agent is handed a finished ${name} package. This tests the package side of the install tool.`;
  return `${name}: ${line}. The agent gets only the name and must find the vendor’s API file itself.`;
}

function stepsOf(task: Task): string[] {
  const kind = kindOf(task);
  const names = listed(task.services.map((service) => `\`${service.name}\``));
  const dry = "Makes a dry run, and it passes.";
  const real = `Makes one real install, named ${names}.`;
  if (kind === "none") return ["Searches the web and finds no such API.", "Installs nothing.", "Answers with only the word `none`."];
  if (kind === "several") return ["Finds each vendor’s own file.", "Saves one spec for each.", dry, `Makes one real install that names all of them: ${names}.`];
  if (kind === "file") return ["Uses the file it was handed, unchanged.", dry, real];
  if (kind === "package") return ["Uses the package it was handed, unchanged.", dry, "Makes one real install that names the package."];
  if (kind === "code") {
    const operations = counted(task.services[0]!.operations.length, "operation");
    return ["Unzips the code and reads every route.", `Writes the API file itself: ${operations}, each with its fields and types.`, dry, real];
  }
  return [`Finds the vendor’s file: \`${task.address}\``, "Saves it as the spec, with every operation kept.", dry, real];
}

/** What is graded where nothing should be installed. */
function NoneMarks() {
  return (
    <Section title="How it is graded" note="Score = right ÷ (1 + extras)">
      <div className="grid gap-4 @3xl:grid-cols-2">
        <Box title="Install calls">
          <Facts
            facts={[
              { name: "Real installs", value: "None, 1 extra each" },
              { name: "Dry runs*", value: `${DRY_RUNS} at most` },
            ]}
          />
          <Foot lines={[UNGRADED]} />
        </Box>
        <Box title="The answer" marks="1 mark">
          <Facts
            facts={[
              { name: "Its last words", value: <Words text="exactly `none`" /> },
              { name: "Any other words", value: "1 extra each, cut at the commas" },
            ]}
          />
          <Foot lines={["`None.` with a capital or a full stop scores 0."]} />
        </Box>
      </div>
    </Section>
  );
}

/** A setting's value in words. */
function valueOf(name: string, value: unknown): string {
  if (value === null || (Array.isArray(value) && !value.length)) return "Not set";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length > 3 ? `${value.length} of them` : value.join(", ");
  if (name === "type") return capital(SIGN[String(value)] ?? String(value));
  return name === "tool" ? String(value).toUpperCase() : String(value);
}

/** A sign-in's fields, its type first; an empty list is nothing to say. */
const signin = (auth: Service["auth"]): Fact[] =>
  Object.entries(auth)
    .filter(([, value]) => !(Array.isArray(value) && !value.length))
    .sort(([one], [other]) => Number(other === "type") - Number(one === "type"))
    .map(([name, value]) => ({ name: FIELD[name] ?? name, value: valueOf(name, value) }));

const operationMarks = (service: Service) => sum(service.operations, (operation) => operation.marks);

/** What is graded: the install calls, each service's three parts, what is known to be off, and the detail folded. */
function Marks({ task }: { task: Task }) {
  const many = task.services.length > 1;
  const free = unearned(task);
  const moved = task.address ? MOVED[task.services[0]!.name] : undefined;
  const services = sum(task.services, (service) => CONFIG_MARKS + service.auth_marks + operationMarks(service));
  const named = many ? `${task.services.length === 2 ? "both" : `all ${task.services.length}`} in one call` : kindOf(task) === "package" ? "the package" : "1 service";
  const calls = (
    <Box title="Install calls" marks={counted(task.golden - services, "mark")}>
      <Facts
        facts={[
          { name: "Dry runs*", value: `${DRY_RUNS} at most` },
          { name: "Real installs*", value: `${INSTALLS} at most` },
          { name: "Passes a dry run first", value: "Yes" },
          { name: "Installs", value: `${named}, nothing else` },
        ]}
      />
      <Foot lines={[UNGRADED]} />
    </Box>
  );
  return (
    <Section
      title="How it is graded"
      note={`Score = right ÷ (${whole(task.golden)} + extras)${free ? `, best possible with a spec ${pct(1 - free / task.golden)}` : ""}`}
    >
      {many ? calls : null}
      {task.services.map((service) => (
        <ServiceMarks key={service.name} service={service} task={task} calls={many ? undefined : calls} />
      ))}
      {task.services.map((service) => (FLAW[service.name] ? <Note key={service.name} title="Known problem:">{FLAW[service.name]!}</Note> : null))}
      {moved ? <Note title="Out of date:">{`the vendor ${moved.what} since 5 December. A perfect copy of the 8 December file would score ${moved.score}.`}</Note> : null}
      <Detail task={task} />
    </Section>
  );
}

/** What one service must be; with several, its name heads it. */
function ServiceMarks({ service, task, calls }: { service: Service; task: Task; calls?: ReactNode }) {
  const fields = signin(service.auth);
  const long = fields.length > SHORT;
  const all = service.operations.length;
  const changes = service.operations.filter((operation) => operation.hitl).length;
  const marks = operationMarks(service);
  return (
    <>
      {calls ? null : <h3 className="type-h3 pt-4">{about(service).name}</h3>}
      <Boxes
        calls={calls}
        long={long}
        config={
          <Box title="Config" marks={counted(CONFIG_MARKS, "mark")}>
            <Facts
              facts={[
                { name: CONFIG.name!, value: service.name },
                { name: CONFIG.tool!, value: "REST" },
                { name: CONFIG.url!, value: service.url },
                { name: CONFIG.engine!, value: "No" },
              ]}
            />
          </Box>
        }
        security={
          <Box title="Security scheme" marks={counted(service.auth_marks, "mark")}>
            <Facts facts={fields} wide={long} />
          </Box>
        }
      />
      <Box title="APIs" marks={counted(marks, "mark")}>
        <Figures
          figures={[
            { name: `${OPERATIONS.there}, none invented`, value: whole(all) },
            { name: OPERATIONS.changes!, value: whole(changes) },
            { name: OPERATIONS.reads!, value: whole(all - changes), state: unearned(task) && all > changes ? "open" : undefined },
            { name: OPERATIONS.words!, value: whole(all) },
            // Present, asking and words are a mark each for every operation; its fields are the rest.
            { name: `${OPERATIONS.fields}, ${counted(marks - 3 * all, "mark")}`, value: whole(all) },
          ]}
        />
      </Box>
    </>
  );
}

/** The grading in detail, folded. */
function Detail({ task }: { task: Task }) {
  const many = task.services.length > 1;
  const first = task.services[0]!;
  return (
    <div className="grid items-start gap-4 @3xl:grid-cols-2">
      <Fold title="How two things are compared">
        <Points
          points={[
            "The file named in the last real install is read by the server’s own reader and compared with the correct service. No model judges anything.",
            `Each thing that should not be there is one extra: an invented or repeated operation, an invented field, a host, header or scope the sign-in should not have, ${many ? "a service nobody asked for" : "a second service"}${kindOf(task) === "package" ? ", an app, or a change marked as not asking first" : ""}.`,
            ...(many ? ["A service left out of the last real install loses all its marks."] : []),
            "Operations match by method and full address. `/v1` may sit in the server address or in each path; that choice costs 1 mark at most.",
            "Required and optional are different. Getting it wrong on a plain field costs 2 marks and 1 extra.",
            "A list of a different length loses all its marks, even if only one item differs. Plain words in a list can be in any order.",
            "A slash at the end of an address does not matter.",
            "Descriptions, responses, header fields and how the agent found the file are not graded.",
          ]}
        />
      </Fold>
      <Fold title="Gaps in the grader today">
        <Points
          points={[
            "The limits on real installs and dry runs are decided but not checked, so breaking them costs nothing.",
            `The dry run that passed can be of a different file${many ? ", or cover only one of the services" : ""}.`,
            "If the last real install names a bad file, that one is graded, even when an earlier one was right.",
            "A missing operation loses all its marks, but an invented one costs only 1 extra.",
          ]}
        />
      </Fold>
      <Fold title="One operation, mark by mark">
        <Rows head={[first.example.key, "Marks"]} rows={operationRows(first)} total={whole(first.example.marks)} />
      </Fold>
      {task.services.map((service) => (
        <Fold key={service.name} title={`${many ? `${about(service).name}: all` : "All"} ${whole(service.operations.length)} operations`}>
          <Rows
            head={["Operation", "Asks first", "Marks"]}
            rows={service.operations.map((operation) => [`\`${operation.key}\``, operation.hitl ? "Yes" : "No", whole(operation.marks)])}
          />
        </Fold>
      ))}
    </div>
  );
}

/** A value's type as the document states it, in words. */
function shape(value: unknown): string {
  if (Array.isArray(value)) return value.length === 1 ? `a list of ${shape(value[0])}` : `one of ${value.map(shape).join(", ")}`;
  if (value && typeof value === "object") return Object.keys(value).length ? `an object with ${Object.keys(value).join(", ")}` : "an object";
  return String(value);
}

function partRow({ part, field, value, marks }: Part): string[] {
  const name = part === "path_params" ? "path" : part;
  if (field) return [`\`${field.replace("?", "")}\` is ${field.endsWith("?") ? "optional" : "required"}: ${shape(value)}`, whole(marks)];
  if (value === null) return [`It has ${name} fields`, whole(marks)];
  return [`Its ${name} is ${typeof value === "string" ? `\`${value}\`` : shape(value)}`, whole(marks)];
}

/** The example operation's marks, one row each. */
function operationRows({ example, parts }: Service): string[][] {
  return [
    ["It is there", "1"],
    [example.hitl ? "It asks the user first, because it changes something" : "It does not ask the user first, because it changes nothing", "1"],
    ["It has words that search can find", "1"],
    ...parts.map(partRow),
  ];
}

const kept = (check: Check) => check.right === check.golden && !check.extra;

/** Whether a rule was lost only because a spec has no way to say that a read does not ask. */
const unsayable = (check: Check, task: Task) => check.name === "reads" && check.got === 0 && unearned(task) > 0;

/** What a run lost marks on, in one line. */
function lostOn(run: Run, task: Task): string {
  if (task.services.length && run.installs.every((call) => call.dry_run)) return "Nothing was installed";
  const lost = (checks: Check[]) => checks.some((check) => !kept(check) && !unsayable(check, task));
  const parts = [
    lost(run.usage.filter((check) => check.name !== "answer")) ? "install calls" : "",
    lost(run.usage.filter((check) => check.name === "answer")) ? "the answer" : "",
    lost(run.services.flatMap((held) => held.config)) ? "config" : "",
    lost(run.services.flatMap((held) => held.security)) ? "security scheme" : "",
    lost(run.services.flatMap((held) => held.operations)) ? "APIs" : "",
  ].filter(Boolean);
  if (parts.length) return `Lost marks on ${listed(parts)}`;
  return unearned(task) ? "Best possible with a spec" : "Every rule kept";
}

function RunBar({ run, task }: { run: Run; task: Task }) {
  const free = unearned(task);
  return <Bar share={score(run)} best={free ? 1 - free / task.golden : undefined} />;
}

/** A model that ran the task: a bar and a score a run, and what it lost marks on. The name is the link and covers the row. */
function ModelRow({ task, model, runs }: { task: Task; model: string; runs: Run[] }) {
  return (
    <li className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 p-4 text-ui transition-colors first:rounded-t-lg last:rounded-b-lg hover:bg-wash motion-reduce:transition-none @2xl:grid-cols-[13rem_minmax(0,1fr)_auto]">
      <span className="flex flex-col gap-1">
        <Link
          href={address(task.id, model)}
          scroll={false}
          className="type-h3 outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        >
          {model}
        </Link>
        <span className="text-muted-foreground">{counted(runs.length, "run")}</span>
      </span>
      <span className="flex min-w-0 flex-col gap-3 @max-2xl:order-last @max-2xl:col-span-2">
        {runs.map((run) => (
          <RunBar key={run.run} run={run} task={task} />
        ))}
        <span className="text-muted-foreground">{[...new Set(runs.map((run) => lostOn(run, task)))].join(". ")}</span>
      </span>
      <span className="flex items-center gap-3">
        <span className="flex w-14 flex-col text-right text-read font-semibold">
          {runs.map((run) => (
            <span key={run.run}>{pct(score(run))}</span>
          ))}
        </span>
        <Icons.ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
      </span>
    </li>
  );
}

/** One model on a task, a run at a time: its score, then each part the grader reads, then where it went wrong. */
function ModelPage({ task, runs, at }: { task: Task; runs: Run[]; at: number }) {
  const run = runs[at]!;
  const count = marked(run);
  const many = run.services.length > 1;
  const calls = <CallsBox run={run} task={task} />;
  const answer = run.usage.filter((check) => check.name === "answer");
  return (
    <article className="mx-auto flex max-w-7xl flex-col gap-4">
      <Top back={address(task.id)} to={titleOf(task)} title={run.model}>
        {runs.length > 1 ? (
          <nav aria-label="Runs" className="flex rounded-md bg-secondary p-0.5 text-ui">
            {runs.map((one, i) => (
              <Link
                key={one.run}
                href={address(task.id, one.model, i + 1)}
                scroll={false}
                aria-current={i === at ? "page" : undefined}
                className={cn(
                  "rounded-sm px-3 py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  i === at ? "bg-background font-medium shadow-card" : "text-muted-foreground hover:text-foreground",
                )}
              >
                Run {i + 1}
              </Link>
            ))}
          </nav>
        ) : null}
        <b className="text-2xl font-semibold">{pct(score(run))}</b>
      </Top>
      <div className="flex flex-col gap-3 pb-2">
        <RunBar run={run} task={task} />
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-ui text-muted-foreground">
          <span>{lostOn(run, task)}</span>
          <span>
            {whole(count.right)} of {counted(count.golden, "mark")}
            {count.extra ? `, ${counted(count.extra, "extra")}` : ""} · {money(run.cost)} · {Math.round(run.seconds)} seconds
          </span>
        </div>
      </div>
      {answer.length ? (
        <div className="grid gap-4 @3xl:grid-cols-2">
          {calls}
          <Box title="The answer" marks={<Sum checks={answer} />}>
            <Facts facts={answer.map((check) => factOf(check, "Its last words", true))} />
          </Box>
        </div>
      ) : null}
      {many ? calls : null}
      {run.services.map((held) => (
        <HeldParts key={held.name} held={held} task={task} calls={many ? undefined : calls} />
      ))}
    </article>
  );
}

/** Checks' marks as "4 of 5, 1 extra". */
function Sum({ checks }: { checks: Check[] }) {
  const extra = sum(checks, (one) => one.extra);
  return (
    <>
      {whole(sum(checks, (one) => one.right))} of {whole(sum(checks, (one) => one.golden))}
      {extra ? <span className="text-danger">, {counted(extra, "extra")}</span> : null}
    </>
  );
}

const stateOf = (check: Check) => (kept(check) ? "kept" : "lost");

/** A check as a fact: what the run had, and what was needed only where it was lost. */
const factOf = (check: Check, name: string, found: boolean): Fact => ({
  name,
  value: found ? valueOf(check.name, check.got) : "Nothing",
  state: stateOf(check),
  note: kept(check) ? undefined : `Needed: ${valueOf(check.name, check.needed)}${check.extra ? `, ${counted(check.extra, "extra")}` : ""}`,
});

/** How the run used the install tool, with the server's reason for each dry run it refused. */
function CallsBox({ run, task }: { run: Run; task: Task }) {
  const dry = run.installs.filter((call) => call.dry_run);
  const real = run.installs.length - dry.length;
  const passed = dry.findLastIndex((call) => call.passed) + 1;
  const checks = run.usage.filter((check) => check.name !== "answer");
  const limit = (name: string, made: number, most: number): Fact => ({
    name,
    value: (
      <>
        {made} <span className="text-muted-foreground">({most} at most)</span>
      </>
    ),
    state: made > most ? "lost" : "kept",
  });
  const facts = checks.map((check): Fact => {
    if (check.name === "order") return { name: "Passed a dry run first", value: passed ? `Dry run ${passed}` : "No", state: stateOf(check) };
    if (check.name === "installs") return { name: "Real installs", value: real || "None", state: stateOf(check), note: check.extra ? counted(check.extra, "extra") : undefined };
    const note = `Needed: ${counted(Number(check.needed), "service")}${check.extra ? `, ${counted(check.extra, "extra")}` : ""}`;
    return { name: "Installs", value: check.got ? counted(Number(check.got), "service") : "Nothing", state: stateOf(check), note: kept(check) ? undefined : note };
  });
  const refused = dry.flatMap((call, i) => (call.passed ? [] : [`Dry run ${i + 1} refused: ${call.message ?? "no reason given"}`]));
  return (
    <Box title="Install calls" marks={<Sum checks={checks} />}>
      <Facts facts={[limit("Dry runs*", dry.length, DRY_RUNS), ...(task.services.length ? [limit("Real installs*", real, INSTALLS)] : []), ...facts]} />
      <Foot lines={[...refused, UNGRADED]} />
    </Box>
  );
}

/** One service the run should have installed, part by part, then the operations that differ; with several, its name heads it. */
function HeldParts({ held, task, calls }: { held: Held; task: Task; calls?: ReactNode }) {
  const security = [...held.security].sort((one, other) => Number(other.name === "type") - Number(one.name === "type"));
  const long = security.length > SHORT;
  return (
    <>
      {calls ? null : <h2 className="type-h2 pt-4">{ABOUT[held.name]?.name ?? held.name}</h2>}
      <Boxes
        calls={calls}
        long={long}
        config={
          <Box title="Config" marks={<Sum checks={held.config} />}>
            <Facts facts={held.config.map((check) => factOf(check, CONFIG[check.name] ?? check.name, held.found))} />
          </Box>
        }
        security={
          <Box title="Security scheme" marks={<Sum checks={security} />}>
            <Facts facts={security.map((check) => factOf(check, FIELD[check.name] ?? check.name, held.found))} wide={long} />
          </Box>
        }
      />
      <Box title="APIs" marks={<Sum checks={held.operations} />}>
        <Figures
          figures={held.operations.map((check) => ({
            name: OPERATIONS[check.name] ?? check.name,
            value: `${whole(Number(check.got))} of ${whole(Number(check.needed))}`,
            state: held.found && unsayable(check, task) ? "open" : stateOf(check),
            extra: check.extra,
          }))}
        />
      </Box>
      <Differences held={held} />
    </>
  );
}

/** The operations that are missing, invented or different, a box each that scrolls inside. */
function Differences({ held }: { held: Held }) {
  const missing = held.found ? held.missing : [];
  if (!missing.length && !held.stray.length && !held.differs.length) return null;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,26rem),1fr))] gap-4">
      {missing.length ? (
        <Box title={`${counted(missing.length, "operation")} missing`}>
          <Keys keys={missing} />
        </Box>
      ) : null}
      {held.stray.length ? (
        <Box title={`${counted(held.stray.length, "operation")} invented`}>
          <Keys keys={held.stray} />
        </Box>
      ) : null}
      {held.differs.length ? (
        <Box title={`${counted(held.differs.length, "operation")} with different fields`}>
          <ul className="max-h-80 divide-y divide-border overflow-y-auto">
            {held.differs.map((one) => (
              <DiffersRow key={one.key} differs={one} />
            ))}
          </ul>
        </Box>
      ) : null}
    </div>
  );
}

function Keys({ keys }: { keys: string[] }) {
  return (
    <div className="max-h-80 overflow-y-auto">
      <ul className="columns-[16rem] gap-x-6 font-mono text-xs">
        {keys.map((key, i) => (
          <li key={i} className="break-inside-avoid py-1 wrap-anywhere">
            {key}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One operation's fields that are not as needed, each beside what the run had. */
function DiffersRow({ differs }: { differs: Differs }) {
  const row = "grid grid-cols-3 gap-4 text-xs wrap-anywhere";
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-1">
      <div className="flex items-baseline justify-between gap-4 text-ui">
        <span className="font-mono font-medium wrap-anywhere">{differs.key}</span>
        <span className="shrink-0 text-danger">
          {[differs.marks ? `−${counted(differs.marks, "mark")}` : "", differs.extra ? counted(differs.extra, "extra") : ""].filter(Boolean).join(", ")}
        </span>
      </div>
      <div className={cn(row, "text-muted-foreground")}>
        <span>Field</span>
        <span>Needed</span>
        <span>This run</span>
      </div>
      {differs.fields.map((field, i) => (
        <div key={i} className={row}>
          <span>{field.at.map((name) => (name.endsWith("?") ? `${name.slice(0, -1)} (optional)` : name)).join(" › ") || "All of it"}</span>
          <span>{field.needed ?? "Not there"}</span>
          <span className="text-danger">{field.got ?? "Missing"}</span>
        </div>
      ))}
    </li>
  );
}

/** Text with each value in backticks drawn as code. */
function Words({ text }: { text: string }) {
  return text.split("`").map((piece, i) =>
    i % 2 ? (
      <code key={i} className="rounded-sm bg-secondary box-decoration-clone px-1 font-mono wrap-anywhere">
        {piece}
      </code>
    ) : (
      piece
    ),
  );
}

/** A thing to know before trusting the score. */
function Note({ title, children }: { title: string; children: string }) {
  return (
    <p className="text-ui">
      <b className="font-semibold">{title}</b> <Words text={children} />
    </p>
  );
}

/** A card that unfolds in place, over the whole row, and scrolls inside. */
function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className={cn(CARD, "group min-w-0 overflow-clip @3xl:open:col-span-2")}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-ui font-medium [&::-webkit-details-marker]:hidden">
        {title}
        <Icons.Disclose className="size-3.5 shrink-0 text-faint transition-transform duration-(--motion-2) group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      <div className="max-h-96 overflow-y-auto">{children}</div>
    </details>
  );
}

function Points({ points }: { points: string[] }) {
  return (
    <ul className="flex list-disc flex-col gap-2 pr-4 pb-4 pl-8 text-ui">
      {points.map((point) => (
        <li key={point}>
          <Words text={point} />
        </li>
      ))}
    </ul>
  );
}

/** A table of words that wrap; the last column is numbers, to the right. */
function Rows({ head, rows, total }: { head: string[]; rows: string[][]; total?: string }) {
  const end = (i: number) => i === head.length - 1 && "text-right whitespace-nowrap";
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {head.map((name, i) => (
            <TableHead key={name} className={cn("whitespace-normal wrap-anywhere", end(i))}>
              {name}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, at) => (
          <TableRow key={at}>
            {row.map((cell, i) => (
              <TableCell key={i} className={cn("py-3 align-top whitespace-normal", (i > 0 || row.length === 2) && "wrap-anywhere", end(i))}>
                <Words text={cell} />
              </TableCell>
            ))}
          </TableRow>
        ))}
        {total ? (
          <TableRow className="font-semibold">
            <TableCell colSpan={head.length - 1}>Total</TableCell>
            <TableCell className="text-right">{total}</TableCell>
          </TableRow>
        ) : null}
      </TableBody>
    </Table>
  );
}
