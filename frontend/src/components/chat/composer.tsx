"use client";

// The input surface: a plain multi-line textarea that grows with its text
// (one line to start, up to a cap, then scrolls) between the add-a-file button
// and Send — or Stop, with a working cue, while a turn is in flight. Under the
// box, the permission mode on the left; the model, how full the window is and
// how long the turn has run on the right. Enter submits, Shift+Enter breaks a line,
// Escape stops a running turn. Files stage eagerly (the parent uploads on
// pick or on drop anywhere over the input card); the chips below are the
// staged facts the next turn cites. Its foot clears an iPhone's home indicator.
import { Icons } from "@/lib/icons";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Menu, copyItem } from "@/components/app/menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TONE_TEXT, windowTone } from "@/lib/status";
import { cn } from "@/lib/utils";
import {
  NO_USAGE,
  fmtTokens,
  type Attachment,
  type Usage,
} from "@/lib/chat-stream";
import { Count } from "@/components/motion";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { PermissionMode } from "@/lib/permission";
import type { ModelChoices } from "./console";
import { ModelPicker } from "./model-picker";
import { PermissionPicker } from "./permission-picker";

import { useElapsed } from "./steps";

/** 412 → "412 B", 2_150 → "2.1 KB" — matches the transcript's size face. */
function sizeOf(bytes: number): string {
  return bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;
}

/** How full the window is: a 14px ring and the share beside it (`3%`), as
 *  editors show context. Quiet while there is room; the ring and the number
 *  turn warning past four fifths and danger past nine tenths (status only for
 *  the exception). Hovering says it in full: the window, then the chat's
 *  totals as label and value rows. */
function WindowMeter({
  used,
  capacity,
  usage,
}: {
  used: number;
  capacity: number;
  usage: Usage;
}) {
  const share = capacity > 0 ? Math.min(1, used / capacity) : 0;
  const tone = windowTone(share);
  const ink = tone === "success" ? "text-muted-foreground" : TONE_TEXT[tone];
  const percent = share > 0 && share < 0.01 ? "<1%" : `${Math.round(share * 100)}%`;
  // r 5.5 in a 14 box: the arc runs clockwise from the top.
  const round = 2 * Math.PI * 5.5;
  const rows: [string, number][] = [
    ["Input", usage.input],
    ["Output", usage.output],
    ...(usage.cached > 0 ? [["Cached", usage.cached] as [string, number]] : []),
  ];
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn("inline-flex h-7 items-center gap-1 text-xs tabular-nums", ink)}
          role="img"
          aria-label={`Context window ${percent} used, ${fmtTokens(used)} of ${fmtTokens(capacity)} tokens`}
        >
          <svg viewBox="0 0 14 14" className="size-3.5 -rotate-90" aria-hidden>
            <circle cx="7" cy="7" r="5.5" fill="none" strokeWidth="2" className="stroke-border" />
            <circle
              cx="7"
              cy="7"
              r="5.5"
              fill="none"
              strokeWidth="2"
              strokeLinecap="round"
              stroke="currentColor"
              strokeDasharray={round}
              strokeDashoffset={round * (1 - Math.max(0.03, share))}
              className="transition-[stroke-dashoffset] duration-200 motion-reduce:transition-none"
            />
          </svg>
          {percent}
        </span>
      </TooltipTrigger>
      <TooltipContent className="flex min-w-44 flex-col gap-2 tabular-nums">
        <span className="font-medium text-popover-foreground">
          Context <Count value={used} format={fmtTokens} /> of {fmtTokens(capacity)}
        </span>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-xs">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right text-popover-foreground">{fmtTokens(value)}</dd>
            </div>
          ))}
        </dl>
        <span className="text-xs text-muted-foreground">Totals for this chat</span>
      </TooltipContent>
    </Tooltip>
  );
}

/** How long the turn has run, from the request's send to its end, beside the
 *  meter: the same tick as the tool rows while it runs, then the final time
 *  held until the next request. */
function TurnClock({
  sentAt,
  doneAt,
  busy,
}: {
  sentAt?: number;
  doneAt?: number;
  busy: boolean;
}) {
  const clock = useElapsed(sentAt, busy ? undefined : doneAt, busy);
  if (clock === null) return null;
  return (
    <span
      className={cn(
        "text-xs tabular-nums",
        busy ? "text-foreground" : "text-muted-foreground",
      )}
      aria-label={
        busy ? `Turn running for ${clock}` : `Last turn took ${clock}`
      }
    >
      {clock}
    </span>
  );
}

export function Composer({
  draft,
  onDraftChange,
  busy,
  sentAt,
  doneAt,
  onSubmit,
  onStop,
  models,
  model,
  onModelChange,
  permissionMode,
  onPermissionModeChange,
  attachments,
  uploading,
  uploadError,
  onPickFiles,
  onRemoveAttachment,
  used = 0,
  usage = NO_USAGE,
  hints,
  intro = false,
  waiting = false,
}: {
  draft: string;
  onDraftChange: (draft: string) => void;
  busy: boolean;
  /** When the last request was sent and when its turn ended; the clock beside the meter runs between them. */
  sentAt?: number;
  doneAt?: number;
  onSubmit: () => void;
  onStop: () => void;
  /** The models a turn may run on; the window's capacity rides here, for the meter. */
  models: ModelChoices | null;
  model: string | null;
  onModelChange: (spec: string | null) => void;
  permissionMode: PermissionMode;
  onPermissionModeChange: (mode: PermissionMode) => void;
  attachments: Attachment[];
  uploading: boolean;
  uploadError: string | null;
  onPickFiles: (files: FileList | null) => void;
  onRemoveAttachment: (index: number) => void;
  /** The window at the last model call, tokens — what the model is told; 0 before the first call. */
  used?: number;
  /** The chat's totals, for the meter's tooltip. */
  usage?: Usage;
  /** An empty box rolls through these in place of its placeholder (the new chat's examples). */
  hints?: string[];
  /** The new chat's arrival: the box's top edge catches the light once. */
  intro?: boolean;
  /** A card in the chat waits on you: the edge holds a saffron ring. */
  waiting?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const canSend = Boolean(draft.trim() || attachments.length) && !uploading;
  // Drop lands on the whole input card. Drag state is a counter: entering a
  // child fires dragenter/leave pairs, and only the matching leave clears it.
  const dragCount = useRef(0);
  // The example the empty box shows now; it moves on every few seconds.
  const [hint, setHint] = useState(0);
  const rolling = Boolean(hints?.length) && !draft;
  useEffect(() => {
    if (!rolling || !hints) return;
    const timer = setInterval(
      () => setHint((i) => (i + 1) % hints.length),
      3600,
    );
    return () => clearInterval(timer);
  }, [rolling, hints]);
  return (
    // suppressHydrationWarning (form): a browser extension — a
    // grammar/autofill tool — stamps its own attributes (e.g. __gcruniqueid) on
    // the input before React hydrates, which is not ours to match. The same
    // guard the sign-in and setup forms already carry.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="mx-auto w-full max-w-3xl shrink-0 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      suppressHydrationWarning
    >
      <div
        onDragEnter={(e) => {
          e.preventDefault();
          if (busy) return;
          dragCount.current += 1;
          setDragging(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => {
          e.preventDefault();
          dragCount.current = Math.max(0, dragCount.current - 1);
          if (dragCount.current === 0) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragCount.current = 0;
          setDragging(false);
          if (busy) return;
          if (e.dataTransfer.files?.length) onPickFiles(e.dataTransfer.files);
        }}
        data-slot="composer"
        className={cn(
          "relative rounded-xl border border-border bg-field shadow-field transition-colors focus-within:border-foreground/20",
          dragging && "border-foreground/30 bg-wash",
        )}
      >
        {/* The living run: a white light round the edge while a turn is in
            flight; a still saffron ring while a card waits on you. */}
        {busy || waiting ? <span className="run-edge" data-tone={busy ? "run" : "wait"} aria-hidden /> : null}
        {intro && !busy ? <span className="edge-sweep" aria-hidden /> : null}
        {/* One row: add a file, the field, send. The field starts one line
            tall and grows as the text does (field-sizing), up to its cap; the
            buttons stay on its last line. */}
        <div className="flex items-end gap-2 px-2 py-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Attach a file"
            title="Attach a file"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="shrink-0 text-muted-foreground"
          >
            <Icons.Add className="size-5" aria-hidden />
          </Button>
          <Input
            ref={fileRef}
            type="file"
            multiple
            hidden
            aria-label="Attach files"
            onChange={(e) => {
              onPickFiles(e.target.files);
              e.target.value = "";
            }}
            className="hidden"
          />
          <div className="relative flex min-w-0 flex-1">
            {rolling && hints ? (
              <span
                key={hint}
                className="hint-in pointer-events-none absolute inset-x-1 top-1 truncate text-read leading-6 text-faint"
                aria-hidden
              >
                {hints[hint % hints.length]}
              </span>
            ) : null}
            <Textarea
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.altKey &&
                  !e.metaKey &&
                  !e.ctrlKey
                ) {
                  e.preventDefault();
                  onSubmit();
                } else if (e.key === "Escape" && busy) {
                  e.preventDefault();
                  onStop();
                }
              }}
              placeholder={hints?.length ? undefined : "Message Vasishta"}
              rows={1}
              id="chat-message"
              aria-label="Message"
              className="max-h-56 min-h-8 flex-1 resize-none rounded-none border-0 bg-transparent px-1 py-1 text-read leading-6 shadow-none focus-visible:ring-0 md:text-read"
            />
          </div>
          {busy ? (
            <Button
              type="button"
              size="icon"
              aria-label="Stop the turn"
              onClick={onStop}
              className="shrink-0"
            >
              <Icons.Stop className="settle" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              aria-label="Send message"
              disabled={!canSend}
              className="shrink-0"
            >
              <Icons.Send className="settle" />
            </Button>
          )}
        </div>
        {attachments.length ? (
          <ul
            className="flex flex-wrap gap-2 px-4 pt-1 pb-3"
            aria-label="Attached files"
          >
            {attachments.map((a, i) => (
              // A right click copies its name or takes it off the message, as its ✕ does.
              <Menu
                key={`${a.staged_file}-${i}`}
                label={a.name}
                items={[
                  copyItem("Copy name", a.name),
                  ...(busy ? [] : ["rule" as const, { label: "Remove", danger: true, onSelect: () => onRemoveAttachment(i) }]),
                ]}
              >
                <li
                  className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-wash py-1 pr-1 pl-3 text-xs"
                >
                  <span className="max-w-48 truncate font-mono" title={a.name}>
                    {a.name}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {sizeOf(a.bytes)}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove ${a.name}`}
                    disabled={busy}
                    onClick={() => onRemoveAttachment(i)}
                  >
                    <Icons.Close className="size-3" aria-hidden />
                  </Button>
                </li>
              </Menu>
            ))}
          </ul>
        ) : null}
        {uploadError ? (
          <p className="px-4 pb-3 text-ui break-words text-danger" role="alert">
            {uploadError}
          </p>
        ) : null}
      </div>
      {/* Under the box, in the composer's own flow — never over the transcript:
          the permission mode on the left; the model, how full the window is and
          how long the turn has run on the right. */}
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 pt-2">
        <span className="flex items-center gap-3">
          <PermissionPicker
            value={permissionMode}
            onChange={onPermissionModeChange}
            disabled={busy}
          />
          {uploading ? (
            <span className="text-xs text-muted-foreground" aria-live="polite">
              Uploading…
            </span>
          ) : null}
        </span>
        <span className="flex items-center gap-3">
          <ModelPicker
            models={models}
            value={model}
            onChange={onModelChange}
            disabled={busy}
          />
          {used > 0 && models ? (
            <WindowMeter used={used} capacity={models.window} usage={usage} />
          ) : null}
          <TurnClock sentAt={sentAt} doneAt={doneAt} busy={busy} />
        </span>
      </div>
    </form>
  );
}
