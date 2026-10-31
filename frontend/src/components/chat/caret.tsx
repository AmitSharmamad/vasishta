"use client";

// The cursor at the end of a still-arriving block: a slim ink bar that fades
// softly out and back, the way a modern editor's cursor rests. Shared by
// every typing surface (streaming answers via prose, thinking, pending, a
// running tool row) so the in-flight mark reads as one.
export function Caret() {
  return (
    <span
      aria-hidden
      className="caret-block ml-1 inline-block h-[1.05em] w-0.5 translate-y-[0.15em] rounded-[1px] bg-foreground"
    />
  );
}
