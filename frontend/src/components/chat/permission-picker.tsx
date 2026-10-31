"use client";

// Which permission mode the next turn asks for, beside the model picker:
// Manual (the default) asks before every call, Auto (recommended) lets reads
// run and asks before writes.
// Kernel tools are never gated, whatever the mode.
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PERMISSION_FACE, PERMISSION_MODES, permissionModeOf, type PermissionMode } from "@/lib/permission";

/** The mode marked as the one to pick. */
const RECOMMENDED: PermissionMode = "auto";

export function PermissionPicker({
  value,
  onChange,
  disabled,
}: {
  value: PermissionMode;
  onChange: (mode: PermissionMode) => void;
  disabled: boolean;
}) {
  const current = PERMISSION_FACE[value].label;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled}
          className="text-muted-foreground"
          aria-label={`Permission mode: ${current}`}
          title="Permission mode"
        >
          <span>{current}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-64">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => onChange(permissionModeOf(next) ?? value)}
        >
          {PERMISSION_MODES.map((mode) => (
            <DropdownMenuRadioItem key={mode} value={mode}>
              <span className="flex min-w-0 flex-col">
                <span>
                  {PERMISSION_FACE[mode].label}
                  {mode === RECOMMENDED ? (
                    <span className="ml-2 text-xs text-muted-foreground">Recommended</span>
                  ) : null}
                </span>
                <span className="text-xs text-muted-foreground">{PERMISSION_FACE[mode].hint}</span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
