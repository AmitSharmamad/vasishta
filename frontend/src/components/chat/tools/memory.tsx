"use client";

// Memories as notes. A fact and a procedure are told apart by their glyph
// and word; trust is said in words (untrusted, staged), never only a hue.
// Remember is the note as saved; Recall the notes that came back, in the
// order they were found; Revise the note with the old text struck above the
// new; Forget the note struck through.
import { Icons } from "@/lib/icons";
import { State } from "@/components/app/state";
import { cn } from "@/lib/utils";
import { Band, Chip, Empty, Failure, Frame, Outcome, duration, plural, words } from "./kit";
import {
  phaseOf,
  type Call,
  type ForgetArgs,
  type ForgetResult,
  type Memory,
  type MemoryType,
  type RecallArgs,
  type RecallResult,
  type RememberArgs,
  type RememberResult,
  type ReviseArgs,
  type ReviseResult,
} from "./types";

/** A memory's kind as its glyph and word, as every memory card says it. */
export function Kind({ type }: { type: MemoryType }) {
  const Glyph = type === "procedure" ? Icons.Procedure : Icons.Memory;
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground">
      <Glyph className="size-3" aria-hidden />
      {type === "procedure" ? "Procedure" : "Fact"}
    </span>
  );
}

/** One note: its id, kind, trust, tags, then the body as written. */
export function MemoryNote({ memory, struck = false }: { memory: Memory; struck?: boolean }) {
  return (
    <article className="grid gap-1.5">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {memory.id ? <span className="font-mono text-xs text-foreground">#{memory.id}</span> : null}
        <Kind type={memory.type} />
        {memory.untrusted ? <State state="untrusted" tone="paused" className="text-xs" /> : null}
        {memory.state && memory.state !== "live" ? <State state={memory.state} className="text-xs" /> : null}
        {memory.tags.map((t) => (
          <Chip key={t}>{t}</Chip>
        ))}
      </header>
      <p
        className={cn(
          "text-ui leading-6 break-words whitespace-pre-wrap",
          struck ? "text-muted-foreground line-through decoration-danger/70" : "text-foreground",
        )}
      >
        {memory.body}
      </p>
    </article>
  );
}

function failedBand(error: NonNullable<Call<unknown, unknown>["error"]>) {
  return (
    <Band title={<Outcome phase="failed" label={words(error.refusal ?? error.code)} />}>
      <Failure error={error} />
    </Band>
  );
}

export function RememberCard({ call }: { call: Call<RememberArgs, RememberResult> }) {
  const phase = phaseOf(call);
  const { args, result, error } = call;
  return (
    <Frame
      phase={phase}
      head={
        <>
          <Icons.Remember className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="text-muted-foreground">Remembered</span>
        </>
      }
      aside={
        <>
          {result ? <span>{result.state === "staged" ? "Staged until it proves out" : "Saved"}</span> : null}
          {call.ms !== undefined ? duration(call.ms) : null}
        </>
      }
    >
      {phase === "failed" ? (
        failedBand(error!)
      ) : (
        <Band>
          <MemoryNote
            memory={{
              id: result?.id ?? 0,
              type: args.memory_type ?? "fact",
              body: args.body,
              tags: args.tags ?? [],
              untrusted: result?.untrusted,
              state: result?.state === "staged" ? "staged" : undefined,
            }}
          />
        </Band>
      )}
    </Frame>
  );
}

export function RecallList({ call }: { call: Call<RecallArgs, RecallResult> }) {
  const phase = phaseOf(call);
  const { args, result, error } = call;
  const found = result?.memories ?? [];
  return (
    <Frame
      phase={phase}
      head={
        <>
          <Icons.Recall className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="text-muted-foreground">Recalled</span>
          <span className="min-w-0 truncate text-foreground">{args.query}</span>
          {args.tags?.map((t) => (
            <Chip key={t} tone="accent">
              {t}
            </Chip>
          ))}
        </>
      }
      aside={
        <>
          {result ? <span>{plural(found.length, "memory", "memories")}</span> : null}
          {call.ms !== undefined ? duration(call.ms) : null}
        </>
      }
    >
      {phase === "failed" ? (
        failedBand(error!)
      ) : result ? (
        found.length === 0 ? (
          <Band>
            <Empty>Nothing remembered matches this yet.</Empty>
          </Band>
        ) : (
          <ol className="divide-y divide-border-muted border-t border-border">
            {found.map((m) => (
              <li key={m.id} className="px-3.5 py-3">
                <MemoryNote memory={m} />
              </li>
            ))}
          </ol>
        )
      ) : null}
    </Frame>
  );
}

export function MemoryDiff({ call }: { call: Call<ReviseArgs, ReviseResult> }) {
  const phase = phaseOf(call);
  const { args, result, error } = call;
  const before = result?.before;
  const after: Memory | null = before
    ? {
        ...before,
        body: args.body ?? before.body,
        type: args.memory_type ?? before.type,
        tags: args.tags ?? before.tags,
      }
    : null;
  return (
    <Frame
      phase={phase}
      head={
        <>
          <Icons.Revise className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="text-muted-foreground">Revised</span>
          <span className="font-mono text-xs text-foreground">#{args.memory_id}</span>
        </>
      }
      aside={call.ms !== undefined ? duration(call.ms) : null}
    >
      {phase === "failed" ? (
        failedBand(error!)
      ) : before && after ? (
        <>
          <Band title={<span>Was</span>}>
            <MemoryNote memory={before} struck />
          </Band>
          <Band title={<span>Now</span>}>
            <MemoryNote memory={after} />
          </Band>
        </>
      ) : args.body ? (
        <Band>
          <p className="text-ui leading-6 whitespace-pre-wrap text-foreground">{args.body}</p>
        </Band>
      ) : null}
    </Frame>
  );
}

export function ForgetCard({ call }: { call: Call<ForgetArgs, ForgetResult> }) {
  const phase = phaseOf(call);
  const { args, result, error } = call;
  return (
    <Frame
      phase={phase}
      head={
        <>
          <Icons.Forget className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="text-muted-foreground">Forgot</span>
          <span className="font-mono text-xs text-foreground">#{args.memory_id}</span>
        </>
      }
      aside={
        <>
          {result ? <span>Revoked, kept for the record</span> : null}
          {call.ms !== undefined ? duration(call.ms) : null}
        </>
      }
    >
      {phase === "failed" ? (
        failedBand(error!)
      ) : result?.memory ? (
        <Band>
          <MemoryNote memory={result.memory} struck />
        </Band>
      ) : null}
    </Frame>
  );
}
