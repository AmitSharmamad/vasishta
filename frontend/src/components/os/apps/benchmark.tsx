"use client";

// Benchmark: the install tasks, how each is graded, and the kept runs.
// The front page is two charts (every run's score by model, the cost of a run)
// and the tasks; `task` in the address opens one task's page: what it is, what
// is graded, then the models that ran it. `model` beside it opens that model's
// page, one run at a time (`run`). Every mark is benchmark/charts.json's
// (lib/benchmark.ts), which the grader's own code fills.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import type { Charts, Held, Run, Service, Task } from "@/lib/benchmark";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/app/empty-state";
import { SEGMENTED, segment } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/** The models in the order the charts and a task's runs list them; one not named here comes last. */
const MODELS = ["Opus 5.5", "Sonnet 5.5", "Haiku 5.5", "DeepSeek v4.1 Flash"];
/** A model's colour on the chart, by its place in MODELS: the theme's own action colours, apart in hue and in lightness. */
const COLOURS = ["orange", "blue", "teal", "violet", "pink", "yellow"];
const colourOf = (model: string) => `var(--action-${COLOURS[rank(model) % COLOURS.length]})`;

/** The most dry runs a service may take, and real installs. */
const DRY_RUNS = 3;
const INSTALLS = 1;

const CARD = "rounded-lg bg-card shadow-card ring-1 ring-border";
const COMMAND = "uv run --project vasishta python benchmark/charts.py";

const SIGN: Record<string, string> = { public: "No sign-in", key: "A key", basic: "HTTP Basic", oauth: "OAuth", signed: "Signed requests" };
const FIELD: Record<string, string> = {
  type: "Type",
  allowed_hosts: "Host",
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
  algorithm: "Algorithm",
  region: "Region",
  service: "Service",
};

const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const whole = (value: number) => value.toLocaleString("en-US");
const counted = (count: number, word: string) => `${whole(count)} ${word}${count === 1 ? "" : "s"}`;
const money = (value: number) => (value >= 0.1 ? `$${value.toFixed(2)}` : `$${value.toPrecision(2)}`);
const sum = <Row,>(rows: Row[], pick: (row: Row) => number) => rows.reduce((total, row) => total + pick(row), 0);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? ""));
const rank = (model: string) => (MODELS.includes(model) ? MODELS.indexOf(model) : MODELS.length);
const address = (task: string, model?: string, run?: number) =>
  `/benchmark?${new URLSearchParams({ task, ...(model ? { model } : {}), ...(run ? { run: String(run) } : {}) })}`;

const titleOf = (task: Task) => listed(task.services.map((service) => capital(service.name)));
const mandatory = (task: Task) => sum(task.services, (service) => service.mandatory);
const operations = (task: Task) => sum(task.services, (service) => service.operations.length);

export function BenchmarkApp({ charts }: { charts: Charts }) {
  const search = useSearchParams();
  const root = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  const task = charts.tasks.find((one) => one.name === search?.get("task"));
  const runs = charts.runs.filter((run) => run.task === task?.name).sort((one, other) => rank(one.model) - rank(other.model));
  const own = runs.filter((run) => run.model === search?.get("model"));
  const here = !task ? "/benchmark" : own.length ? address(task.name, own[0]!.model) : address(task.name);
  useEffect(() => {
    if (last.current && last.current !== here) root.current?.scrollIntoView({ block: "start" });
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

/** The front page: the two charts, then every task. */
function Front({ charts: { tasks, runs } }: { charts: Charts }) {
  const models = [...new Set(runs.map((run) => run.model))].sort((one, other) => rank(one) - rank(other));
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-6">
        <h1 className="type-h1">Install benchmark</h1>
        {runs.length ? (
          <Frontier models={models} runs={runs} />
        ) : null}
      </div>
      <section className="flex flex-col gap-6">
        <h2 className="type-h2">Tasks</h2>
        <ul aria-label="Tasks" className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
          {tasks.map((task) => (
            <TaskCard key={task.name} task={task} runs={runs.filter((run) => run.task === task.name)} />
          ))}
        </ul>
      </section>
    </div>
  );
}

/** A task as a card: its services, what it holds, and its runs at the foot. The name is the link and covers the card. */
function TaskCard({ task, runs }: { task: Task; runs: Run[] }) {
  const models = new Set(runs.map((run) => run.model)).size;
  const done = runs.filter((run) => run.done).length;
  return (
    <li className={cn(CARD, "relative flex min-w-0 flex-col gap-4 p-4 text-ui transition-[box-shadow] hover:ring-input motion-reduce:transition-none")}>
      <span className="flex flex-1 flex-col gap-1">
        <Link
          href={address(task.name)}
          scroll={false}
          className="font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {titleOf(task)}
        </Link>
        <span className="text-muted-foreground">
          {task.services.length > 1 ? `${counted(task.services.length, "service")} in one ask, ` : ""}
          {counted(operations(task), "operation")}
        </span>
      </span>
      <span className="text-xs text-muted-foreground">
        {runs.length ? `${counted(models, "model")} · ${counted(runs.length, "run")} · ${whole(done)} done` : "Not run yet"}
      </span>
    </li>
  );
}

/** The cheapest cost the axis shows, and how many tenfold steps it spans: a run costs from a tenth of a cent to a dollar. */
const FLOOR = -3;
const DECADES = 3;
/** Where a cost sits on the axis, as a share of its width. */
const across = (cost: number) => (Math.log10(cost) - FLOOR) / DECADES;

/** Each model as a point: its runs' average score up, their average cost at list price across. */
function Frontier({ models, runs }: { models: string[]; runs: Run[] }) {
  const points = models.map((model) => {
    const own = runs.filter((run) => run.model === model);
    return { model, runs: own.length, score: sum(own, (run) => run.score) / own.length, cost: sum(own, (run) => run.cost) / own.length };
  });
  return (
    <section className={cn(CARD, "flex min-w-0 flex-col gap-4 p-4")}>
      <div className="flex flex-col gap-1">
        <h2 className="type-h2">Accuracy and cost</h2>
        <p className="text-ui text-muted-foreground">Each point is a model: the average of its runs. Up is more accurate, left is cheaper.</p>
      </div>
      <div className="grid grid-cols-[3rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] gap-x-2 gap-y-2">
        <span className="relative text-xs text-muted-foreground">
          {[0, 25, 50, 75, 100].map((at) => (
            <span key={at} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - at}%` }}>
              {at}%
            </span>
          ))}
        </span>
        <div aria-hidden className="relative h-96 border-b border-l border-border">
          {[25, 50, 75, 100].map((at) => (
            <span key={at} className="absolute inset-x-0 border-t border-border" style={{ top: `${100 - at}%` }} />
          ))}
          {[1, 2, 3].map((step) => (
            <span key={step} className="absolute inset-y-0 border-l border-border" style={{ left: `${(100 * step) / DECADES}%` }} />
          ))}
          {points.map((point) => (
            <span
              key={point.model}
              className="absolute flex -translate-y-1/2 items-center gap-2"
              style={{ left: `calc(${100 * across(point.cost)}% - 0.5rem)`, top: `${100 * (1 - point.score)}%` }}
            >
              <span className="size-4 shrink-0 rounded-full ring-2 ring-card" style={{ background: colourOf(point.model) }} />
              <span className="flex flex-col text-ui leading-tight whitespace-nowrap">
                <span className="font-medium">{point.model}</span>
                <span className="text-xs text-muted-foreground">
                  {pct(point.score)} · {money(point.cost)} · {counted(point.runs, "run")}
                </span>
              </span>
            </span>
          ))}
        </div>
        <span />
        <span className="relative h-4 text-xs text-muted-foreground">
          {["$0.001", "$0.01", "$0.10", "$1"].map((label, step) => (
            <span key={label} className={cn("absolute", step === 0 ? "" : step === DECADES ? "-translate-x-full" : "-translate-x-1/2")} style={{ left: `${(100 * step) / DECADES}%` }}>
              {label}
            </span>
          ))}
        </span>
        <span />
        <span className="text-center text-xs text-muted-foreground">Average cost of a run, at list price, each step ten times the last</span>
      </div>
    </section>
  );
}

function Bar({ share }: { share: number }) {
  return (
    <span aria-hidden className="relative block h-2 rounded-sm bg-dim/20">
      <span className="block h-full rounded-sm bg-primary" style={{ width: `${100 * share}%` }} />
    </span>
  );
}

/** One task: what it is, what is graded, and the models that ran it. */
function TaskPage({ task, runs }: { task: Task; runs: Run[] }) {
  return (
    <article className="mx-auto flex max-w-7xl flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Top back="/benchmark" to="All tasks" title={titleOf(task)} />
        <div className="grid gap-4 @3xl:grid-cols-2">
          <Box title="What the agent is told">
            <p className="text-read font-medium wrap-anywhere">{told(task)}</p>
          </Box>
          <Box title="What it is handed">
            <Facts facts={Object.entries(task.given).map(([place, path]) => ({ name: `/files/${task.handed[place]}`, value: <Words text={`\`${path}\``} /> }))} />
            <Foot lines={["From the test apps in `~/ai/apps`."]} />
          </Box>
        </div>
      </div>
      <Section title="How it is graded" note={`Score = right ÷ (${whole(mandatory(task))} + extras). Fields are optional and never fail a run.`}>
        {task.services.map((service) => (
          <ServiceMarks key={service.name} service={service} many={task.services.length > 1} />
        ))}
        <Limits task={task} />
      </Section>
      <Section title="Runs" note={runs.length ? "Open a model to see its runs against each rule" : undefined}>
        {runs.length ? (
          <ul className={cn(CARD, "divide-y divide-border")}>
            {[...new Set(runs.map((run) => run.model))].map((model) => (
              <ModelRow key={model} task={task} model={model} runs={runs.filter((run) => run.model === model)} />
            ))}
          </ul>
        ) : (
          <p className="text-ui">No model has run this task yet.</p>
        )}
      </Section>
    </article>
  );
}

/** The ask with each handed file at the place the agent finds it. */
function told(task: Task): string {
  return Object.entries(task.handed).reduce((ask, [place, name]) => ask.replace(`{${place}}`, `/files/${name}`), task.ask);
}

/** What one right service must be: its access and operations, then the operations folded. */
function ServiceMarks({ service, many }: { service: Service; many: boolean }) {
  const asks = service.operations.filter((operation) => operation.hitl).length;
  const all = service.operations.length;
  return (
    <>
      {many ? <h3 className="type-h3 pt-2">{capital(service.name)}</h3> : null}
      <div className="grid gap-4 @3xl:grid-cols-2">
        <Box title="Access" marks={counted(2, "mark")}>
          <Facts facts={[{ name: "Address", value: service.url }, ...signin(service.auth)]} />
          <Foot lines={["Either one wrong and the service gets no marks at all."]} />
        </Box>
        <Box title="Operations" marks={counted(1 + 2 * all, "mark")}>
          <Figures
            figures={[
              { name: "Passes a dry run first", value: "Yes" },
              { name: "Present, none invented", value: whole(all) },
              { name: "Ask first", value: whole(asks) },
              { name: "Do not ask", value: whole(all - asks) },
            ]}
          />
          <Foot lines={[`Optional: ${counted(service.optional, "field")} with their types, never a fail.`]} />
        </Box>
      </div>
      <Fold title={`All ${whole(all)} operations of ${service.name}`}>
        <Rows
          head={["Operation", "Asks first", "Fields"]}
          rows={service.operations.map((operation) => [`\`${operation.key}\``, operation.hitl ? "Yes" : "No", whole(operation.fields)])}
        />
      </Fold>
    </>
  );
}

/** The limits on install calls, each mark against a run. */
function Limits({ task }: { task: Task }) {
  const many = task.services.length;
  return (
    <Box title="Install calls" marks="1 extra each">
      <Facts
        facts={[
          { name: "Dry runs", value: `${DRY_RUNS * many} at most` },
          { name: "Real installs", value: `${INSTALLS * many} at most` },
          { name: "A service not asked for", value: "None" },
          { name: "An operation the service does not have", value: "None" },
        ]}
      />
    </Box>
  );
}

const signin = (auth: Record<string, unknown>): Fact[] =>
  Object.entries(auth)
    .filter(([, value]) => !unset(value))
    .map(([name, value]) => ({ name: FIELD[name] ?? name, value: valueOf(name, value) }));

/** A sign-in field with nothing in it: none, or an empty list. */
const unset = (value: unknown) => value === null || value === undefined || (Array.isArray(value) && !value.length);

function valueOf(name: string, value: unknown): string {
  if (unset(value)) return "Not set";
  if (Array.isArray(value)) return value.join(", ");
  if (name === "type") return SIGN[String(value)] ?? String(value);
  return String(value);
}

/** What a run lost marks on, in one line. */
function lostOn(run: Run): string {
  if (run.services.every((held) => !held.found)) return "Nothing was installed";
  const parts = [
    run.calls < 1 ? "install calls" : "",
    run.access < 1 ? "access" : "",
    run.operations < 1 ? "operations" : "",
    run.hitl < 1 ? "asking first" : "",
  ].filter(Boolean);
  if (parts.length) return `Lost marks on ${listed(parts)}${run.access < 1 ? ", so it scores 0" : ""}`;
  return run.fields < 1 ? `Every mandatory mark kept; fields ${pct(run.fields)}` : "Every mark kept";
}

/** A model that ran the task: a bar and a score a run. The name is the link and covers the row. */
function ModelRow({ task, model, runs }: { task: Task; model: string; runs: Run[] }) {
  return (
    <li className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 p-4 text-ui transition-colors first:rounded-t-lg last:rounded-b-lg hover:bg-wash motion-reduce:transition-none @2xl:grid-cols-[13rem_minmax(0,1fr)_auto]">
      <span className="flex flex-col gap-1">
        <Link
          href={address(task.name, model)}
          scroll={false}
          className="type-h3 outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        >
          {model}
        </Link>
        <span className="text-muted-foreground">{counted(runs.length, "run")}</span>
      </span>
      <span className="flex min-w-0 flex-col gap-3 @max-2xl:order-last @max-2xl:col-span-2">
        {runs.map((run) => (
          <Bar key={run.run} share={run.score} />
        ))}
        <span className="text-muted-foreground">{[...new Set(runs.map(lostOn))].join(". ")}</span>
      </span>
      <span className="flex items-center gap-3">
        <span className="flex w-14 flex-col text-right text-read font-semibold">
          {runs.map((run) => (
            <span key={run.run}>{pct(run.score)}</span>
          ))}
        </span>
        <Icons.ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
      </span>
    </li>
  );
}

/** One model on a task, a run at a time: its score, the parts, then each service against the right one. */
function ModelPage({ task, runs, at }: { task: Task; runs: Run[]; at: number }) {
  const run = runs[at]!;
  const earned = sum(run.services, (held) => held.earned);
  return (
    <article className="mx-auto flex max-w-7xl flex-col gap-4">
      <Top back={address(task.name)} to={titleOf(task)} title={run.model}>
        {runs.length > 1 ? (
          <nav aria-label="Runs" className={SEGMENTED}>
            {runs.map((one, i) => (
              <Link key={one.run} href={address(task.name, one.model, i + 1)} scroll={false} aria-current={i === at ? "page" : undefined} className={segment(i === at)}>
                Run {i + 1}
              </Link>
            ))}
          </nav>
        ) : null}
        <b className="type-h1">{pct(run.score)}</b>
      </Top>
      <div className="flex flex-col gap-3 pb-2">
        <Bar share={run.score} />
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-ui text-muted-foreground">
          <span>{lostOn(run)}</span>
          <span>
            {whole(earned)} of {counted(mandatory(task), "mark")} · {money(run.cost)} · {whole(run.tokens.input)} tokens in, {whole(run.tokens.output)} out
          </span>
        </div>
      </div>
      <Box title="Parts">
        <Figures
          figures={[
            { name: "Install calls", value: pct(run.calls), state: run.calls < 1 ? "lost" : "kept" },
            { name: "Access", value: pct(run.access), state: run.access < 1 ? "lost" : "kept" },
            { name: "Operations", value: pct(run.operations), state: run.operations < 1 ? "lost" : "kept" },
            { name: "Asks first", value: pct(run.hitl), state: run.hitl < 1 ? "lost" : "kept" },
            { name: "Fields, optional", value: pct(run.fields), state: "open" },
          ]}
        />
      </Box>
      <div className="grid gap-4 @3xl:grid-cols-2">
        <Box title="Install calls" marks={`${whole(run.installs.length)} made`}>
          <Facts
            facts={run.installs.map((call, i) => ({
              name: `${i + 1}. ${call.dry_run ? "Dry run" : "Real install"}`,
              value: call.names.join(", "),
              state: call.names.every((name) => call.passed.includes(name)) ? "kept" : "lost",
              note: call.names.every((name) => call.passed.includes(name)) ? undefined : "Refused by the server",
            }))}
          />
        </Box>
        {run.services.map((held) => (
          <Access key={held.name} held={held} service={task.services.find((service) => service.name === held.name)!} many={run.services.length > 1} />
        ))}
      </div>
      {run.services.map((held) => (
        <HeldParts key={held.name} held={held} service={task.services.find((service) => service.name === held.name)!} many={run.services.length > 1} />
      ))}
    </article>
  );
}

/** A service's address and sign-in against the right ones: the sign-in is one mark, all its fields together. */
function Access({ held, service, many }: { held: Held; service: Service; many: boolean }) {
  const shown = Object.keys(service.auth).filter((name) => !unset(service.auth[name]));
  const kept = Number(held.url === service.url) + Number(sameAuth(held.auth, service.auth));
  return (
    <Box title={many ? `Access of ${held.name}` : "Access"} marks={`${kept} of 2`}>
      <Facts
        facts={[
          checked("Address", held.url || "Nothing", service.url),
          ...shown.map((name) => checked(FIELD[name] ?? name, valueOf(name, held.auth[name]), valueOf(name, service.auth[name]))),
        ]}
      />
    </Box>
  );
}

/** What the run had beside what was needed, kept when the two are the same. */
function checked(name: string, got: string, needed: string): Fact {
  return got === needed ? { name, value: got, state: "kept" } : { name, value: got, state: "lost", note: `Needed: ${needed}` };
}

function sameAuth(one: Record<string, unknown>, other: Record<string, unknown>): boolean {
  return Object.keys({ ...one, ...other }).every((key) => JSON.stringify(one[key] ?? null) === JSON.stringify(other[key] ?? null));
}

/** A service's operations, asks and fields against the right ones. */
function HeldParts({ held, service, many }: { held: Held; service: Service; many: boolean }) {
  const all = service.operations.length;
  const present = all - held.missing.length;
  return (
    <>
      <Box title={many ? `Operations of ${held.name}` : "Operations"} marks={`${whole(present + present - held.asks.length)} of ${whole(2 * all)}`}>
        <Figures
          figures={[
            { name: "Present", value: `${whole(present)} of ${whole(all)}`, state: held.missing.length ? "lost" : "kept" },
            { name: "Invented", value: whole(held.invented.length), state: held.invented.length ? "lost" : "kept", extra: held.invented.length },
            { name: "Ask first as they should", value: `${whole(present - held.asks.length)} of ${whole(present)}`, state: held.asks.length ? "lost" : "kept" },
            { name: "Fields right, optional", value: `${whole(held.fields_right)} of ${whole(service.optional)}`, state: "open" },
          ]}
        />
      </Box>
      {held.missing.length || held.invented.length || held.asks.length || held.differs.length ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,26rem),1fr))] gap-4">
          {held.missing.length ? (
            <Box title={`${counted(held.missing.length, "operation")} missing`}>
              <Keys keys={held.missing} />
            </Box>
          ) : null}
          {held.invented.length ? (
            <Box title={`${counted(held.invented.length, "operation")} invented`}>
              <Keys keys={held.invented} />
            </Box>
          ) : null}
          {held.asks.length ? (
            <Box title={`${counted(held.asks.length, "operation")} asking wrongly`}>
              <Keys keys={held.asks} />
            </Box>
          ) : null}
          {held.differs.length ? (
            <Box title={`${counted(held.differs.length, "field")} not as needed, optional`}>
              <ul className="max-h-80 divide-y divide-border overflow-y-auto">
                {held.differs.map((one, i) => (
                  <li key={i} className="flex flex-col gap-2 py-3 first:pt-1">
                    <span className="font-mono text-ui font-medium wrap-anywhere">
                      {one.key} › {one.field}
                    </span>
                    <div className="grid grid-cols-2 gap-4 text-xs wrap-anywhere">
                      <span className="flex flex-col gap-1">
                        <span className="text-muted-foreground">Needed</span>
                        <span className="font-mono">{one.needed}</span>
                      </span>
                      <span className="flex flex-col gap-1">
                        <span className="text-muted-foreground">This run</span>
                        <span className="font-mono text-danger">{one.got ?? "Missing"}</span>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </Box>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function Keys({ keys }: { keys: string[] }) {
  return (
    <ul className="columns-[16rem] gap-x-6 font-mono text-xs">
      {keys.map((key) => (
        <li key={key} className="break-inside-avoid py-1 wrap-anywhere">
          {key}
        </li>
      ))}
    </ul>
  );
}

function Top({ back, to, title, children }: { back: string; to: string; title: string; children?: ReactNode }) {
  return (
    <header className="flex flex-col items-start gap-2">
      <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
        <Link href={back} scroll={false}>
          <Icons.ArrowLeft />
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

type Fact = { name: string; value: ReactNode; state?: "kept" | "lost"; note?: string };

function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="text-ui">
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

type Figure = { name: string; value: string; state?: "kept" | "lost" | "open"; extra?: number };

function Figures({ figures }: { figures: Figure[] }) {
  return (
    <ul className={cn("grid gap-x-6 gap-y-2 text-ui", figures.length === 5 ? "@4xl:grid-cols-5" : "@4xl:grid-cols-4")}>
      {figures.map(({ name, value, state, extra }) => (
        <li key={name} className="flex items-baseline justify-between gap-4 @4xl:flex-col-reverse @4xl:justify-end @4xl:gap-1">
          <span className="text-muted-foreground">
            {name}
            {extra ? <span className="text-danger">, {counted(extra, "extra")}</span> : null}
          </span>
          <span className={cn("flex shrink-0 items-center gap-2 font-semibold @4xl:text-lg", state === "lost" && "text-danger", state === "open" && "text-muted-foreground")}>
            {value}
            {state === "kept" || state === "lost" ? <StateMark state={state} /> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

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

function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className={cn(CARD, "group min-w-0 overflow-clip")}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-ui font-medium [&::-webkit-details-marker]:hidden">
        {title}
        <Icons.Disclose className="size-3.5 shrink-0 text-faint transition-transform duration-(--motion-2) group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      <div className="max-h-96 overflow-y-auto">{children}</div>
    </details>
  );
}

function Rows({ head, rows }: { head: string[]; rows: string[][] }) {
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
              <TableCell key={i} className={cn("py-3 align-top whitespace-normal wrap-anywhere", end(i))}>
                <Words text={cell} />
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
