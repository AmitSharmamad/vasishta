"use client";

// What a new chat opens on. The empty transcript names the app, the model, and
// how to write; the standing prompt itself — the exact system prompt the agent
// is assembled with — reads in a dialog, mono and pre-wrapped, because its
// indented map is aligned with spaces and only monospace keeps it true. Under
// it, sample asks — one per thing the agent can actually reach — shown as
// plain labels, not controls.
import { useState } from "react";
import { Icons, type IconType } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// Each sample names the tool family it exercises: rest, websocket, media,
// python, webhook, search, web, postgres — by the service's mark where it has
// one, by the register's glyph where the ask is a channel rather than a brand.
type Sample = ({ mark: string } | { icon: IconType }) & { text: string };

const SAMPLES: Sample[] = [
  { icon: Icons.Channel, text: "Post ‘standup in 5’ to #eng on Slack" },
  { mark: "discord", text: "Watch #support on Discord and tell me when someone mentions a refund" },
  { mark: "google-youtube", text: "Play some lo-fi beats from YouTube" },
  { mark: "python", text: "Chart revenue by month from the CSV I attach" },
  { mark: "github", text: "Ping me whenever a pull request opens on my repo" },
  { mark: "stripe", text: "How do I refund a Stripe charge?" },
  { icon: Icons.Web, text: "Summarise today’s top Hacker News thread" },
  { mark: "postgres", text: "Which customers churned last quarter?" },
];

function SampleGlyph({ sample }: { sample: Sample }) {
  if ("mark" in sample) return <Mark slug={sample.mark} className="size-3.5" />;
  const Icon = sample.icon;
  return <Icon className="size-3.5 shrink-0" aria-hidden />;
}

export function EmptyTranscript({
  model,
  prompt,
}: {
  model: string;
  prompt: string | null;
}) {
  const [open, setOpen] = useState(false);
  // One heading, one line of who answers (and the prompt behind it), then the
  // sample asks as a quiet two-column list: plain text, no chip, since they
  // are examples to read, not buttons to press.
  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="text-center">
        <h2 className="text-xl font-semibold text-foreground">Vasishta</h2>
        <p className="mt-1 flex flex-wrap items-center justify-center gap-x-2 text-ui text-muted-foreground">
          <span>{model}</span>
          {prompt ? (
            <>
              <span aria-hidden>·</span>
              <Button variant="link" size="sm" onClick={() => setOpen(true)} className="h-auto p-0 text-ui">
                Standing prompt
              </Button>
            </>
          ) : null}
        </p>
        {prompt ? (
          <StandingPromptDialog prompt={prompt} open={open} onOpenChange={setOpen} />
        ) : (
          <p className="mt-2 text-ui text-muted-foreground">
            The standing prompt couldn&rsquo;t be read. What you write is still sent.
          </p>
        )}
      </div>
      <h3 className="mt-10 text-ui font-medium text-muted-foreground max-sm:mt-8">Things to try</h3>
      <ul className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {SAMPLES.map((sample) => (
          <li
            key={sample.text}
            className="flex items-start gap-3 text-ui text-foreground/85 [&>*:first-child]:mt-0.5"
          >
            <SampleGlyph sample={sample} />
            <span>{sample.text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-center text-xs text-muted-foreground">
        Enter sends, Shift+Enter for a new line
      </p>
    </div>
  );
}

export function StandingPromptDialog({
  prompt,
  open,
  onOpenChange,
}: {
  prompt: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Standing prompt</DialogTitle>
          <DialogDescription>
            What the agent is assembled with, before you write.
          </DialogDescription>
        </DialogHeader>
        {prompt ? (
          <pre className="max-h-[60vh] overflow-auto font-mono text-ui leading-6 whitespace-pre-wrap text-foreground">
            {prompt}
          </pre>
        ) : (
          <p className="text-sm text-muted-foreground">
            The standing prompt couldn&rsquo;t be read — the agent may be down.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
