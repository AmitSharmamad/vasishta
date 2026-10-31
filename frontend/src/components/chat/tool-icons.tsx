// The glyph each tool call wears, all mono in currentColor so the transcript
// reads as one system: the service's mark where the tool is a brand (python,
// postgres), the register's glyph where it is not. Keyed by the tools' display
// names (or the title-cased fallback the kernel syscalls take); anything else
// wears the tools glyph.
import { Icons, type IconType } from "@/lib/icons";
import { Mark } from "@/lib/marks";

const TOOL_MARKS: Record<string, string> = {
  python: "python",
};

const TOOL_ICONS: Record<string, IconType> = {
  search: Icons.Search,
  fetch: Icons.Docs,
  rest: Icons.Rest,
  bash: Icons.Bash,
  install: Icons.Toolkit,
  uninstall: Icons.Toolkit,
  webhook: Icons.Webhook,
  schedule: Icons.Schedule,
  scheduled: Icons.Timer,
  unschedule: Icons.TimerOff,
  fold: Icons.Fold,
  unfold: Icons.Unfold,
  read: Icons.Read,
  remember: Icons.Remember,
  recall: Icons.Recall,
  revise: Icons.Revise,
  forget: Icons.Forget,
  components: Icons.Render,
  render: Icons.Render,
};

/** The tool's glyph, by its signature's name. */
export function ToolGlyph({ name, className }: { name: string; className?: string }) {
  if (TOOL_MARKS[name]) return <Mark slug={TOOL_MARKS[name]} className={className} />;
  const Icon = TOOL_ICONS[name] ?? Icons.Tools;
  return <Icon className={className} aria-hidden />;
}
