"use client";

// The judge's word on a call: a ring per cited thing. Resting on one, or a
// tap, opens the card a pointer opens, with what was asked and answered.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { hashOf } from "@/lib/chat-stream";
import type { Cited } from "@/lib/judge";
import { CitationCard, usePointers, useStoreNamed } from "./pointers";
import { Ring, Score, labelOf } from "./score";

export function JudgeRings({ cited, className }: { cited: Cited[]; className?: string }) {
  return (
    <div role="group" aria-label="Judge" className={className}>
      <div className="flex flex-wrap gap-1 px-2 py-2">
        {cited.map((one) => (
          <JudgeRing key={one.pointer} cited={one} />
        ))}
      </div>
    </div>
  );
}

function JudgeRing({ cited }: { cited: Cited }) {
  const [open, setOpen] = useState(false);
  const { named } = usePointers();
  const thing = useStoreNamed(cited.pointer, named.get(hashOf(cited.pointer)));
  return (
    <HoverCard open={open} onOpenChange={setOpen} openDelay={100} closeDelay={100}>
      <HoverCardTrigger asChild>
        <Button variant="ghost" onClick={() => setOpen(true)} className="h-auto w-20 flex-col gap-1 rounded-lg px-1 py-2 font-normal">
          <Ring kind={cited.kind} asked={cited.grade} className="mb-1" />
          <Score asked={cited.grade} />
          <span className="text-xs text-muted-foreground">{labelOf(cited.kind)}</span>
        </Button>
      </HoverCardTrigger>
      <HoverCardContent className="w-96 max-w-[calc(100vw-2rem)]">
        <CitationCard pointer={cited.pointer} thing={thing} cited={cited} />
      </HoverCardContent>
    </HoverCard>
  );
}
