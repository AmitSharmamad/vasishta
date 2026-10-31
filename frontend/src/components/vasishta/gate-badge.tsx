// The four-state gate, two ways: labelled, it is the one `<State/>` — a dot in
// the gate's tone and its plain word beside it (Connected, Not connected,
// Sign-in needed, No sign-in needed); dot-only, it is the glyph the eye scans
// down a column (`·` open, `○` configure, `◐` authenticate, `●` ready — see
// ../../lib/gate). A plain server component; a list row and a
// detail page read the same gate.
import { State } from "@/components/app/state";
import { gateFace, gateOf } from "@/lib/gate";
import { cn } from "@/lib/utils";

export function GateBadge({
  gate,
  label = true,
  className = "",
}: {
  gate: string;
  label?: boolean;
  className?: string;
}) {
  const face = gateFace(gate);
  if (!label) {
    return (
      <span className={cn("inline-flex font-mono leading-none", face.tone, className)}>
        <span aria-hidden>{face.glyph}</span>
        <span className="sr-only">{face.label}</span>
      </span>
    );
  }
  return (
    <State
      state={gateOf(gate)}
      label={face.label}
      className={className}
    />
  );
}
