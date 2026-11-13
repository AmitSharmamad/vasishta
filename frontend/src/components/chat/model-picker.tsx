"use client";

// Which model the next turn asks for. The server's startup --model is the
// default; the switchable specs come from /settings (VASISHTA_MODELS). A static
// label when there's nothing to switch to; a menu grouped by provider otherwise.
import { Mark } from "@/lib/marks";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { modelFace } from "@/lib/chat-stream";
import type { ModelChoices } from "./console";

/** The radio group's value for "ride the server's --model" (a null pref). */
const DEFAULT = "";

export function ModelPicker({
  models,
  value,
  onChange,
  disabled,
}: {
  models: ModelChoices | null;
  value: string | null;
  onChange: (spec: string | null) => void;
  disabled: boolean;
}) {
  if (!models) return null;

  const startup = modelFace(models.startup);
  // A remembered spec the server no longer lists still shows, so the choice
  // the console will send is never hidden from the reader.
  const listed = models.switchable.filter((s) => s !== models.startup);
  const specs = value && value !== models.startup && !listed.includes(value)
    ? [...listed, value]
    : listed;
  const currentFace = value ? modelFace(value) : startup;
  const current = currentFace.label;

  if (!specs.length)
    return <span className="text-ui text-muted-foreground">{current}</span>;

  const groups = new Map<string, { spec: string; label: string }[]>();
  for (const spec of specs) {
    const face = modelFace(spec);
    const list = groups.get(face.provider) ?? [];
    list.push({ spec, label: face.label });
    groups.set(face.provider, list);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" disabled={disabled} className="max-w-64 text-muted-foreground max-md:min-w-0 max-md:shrink">
          <span className="min-w-0 truncate">{current}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="max-h-[min(20rem,var(--radix-dropdown-menu-content-available-height))] w-64">
        <DropdownMenuRadioGroup
          value={value ?? DEFAULT}
          onValueChange={(next) => onChange(next === DEFAULT ? null : next)}
        >
          <DropdownMenuRadioItem value={DEFAULT}>
            <span className="min-w-0 truncate">{startup.label}</span>
          </DropdownMenuRadioItem>
          {[...groups].map(([provider, list]) => (
            <div key={provider}>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="label-sm flex items-center gap-2">
                {provider ? <Mark slug={provider} className="size-3.5" /> : null}
                {provider || "other"}
              </DropdownMenuLabel>
              {list.map((m) => (
                <DropdownMenuRadioItem key={m.spec} value={m.spec}>
                  <span className="min-w-0 truncate">{m.label}</span>
                </DropdownMenuRadioItem>
              ))}
            </div>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
