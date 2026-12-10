// The glyph each tool call wears, all mono in currentColor so the transcript
// reads as one system: the register's glyph, a family's base with its verb in
// the corner (install, remember, schedule, new). Keyed by the tools' display
// names (or the title-cased fallback the kernel syscalls take); anything else
// wears the tools glyph.
import { Icons, type IconType } from "@/lib/icons";

export const TOOL_ICONS: Record<string, IconType> = {
  search: Icons.Search,
  fetch: Icons.Docs,
  web: Icons.Web,
  rest: Icons.Rest,
  grpc: Icons.Grpc,
  graphql: Icons.Graph,
  postgres: Icons.Postgres,
  sqlite: Icons.Sqlite,
  mongodb: Icons.Mongodb,
  bash: Icons.Bash,
  python: Icons.Python,
  install: Icons.Install,
  update: Icons.Update,
  uninstall: Icons.Uninstall,
  webhook: Icons.Webhook,
  schedule: Icons.TimerAdd,
  scheduled: Icons.Timers,
  unschedule: Icons.TimerOff,
  new: Icons.NewChat,
  fork: Icons.Spawn,
  join: Icons.Join,
  tell: Icons.ChatTell,
  stop: Icons.ChatStop,
  ps: Icons.Processes,
  keyboard: Icons.Keyboard,
  mouse: Icons.Mouse,
  fold: Icons.Fold,
  unfold: Icons.Unfold,
  read: Icons.Read,
  remember: Icons.Remember,
  recall: Icons.Recall,
  revise: Icons.Revise,
  forget: Icons.Forget,
};

/** The tool's glyph, by its signature's name. */
export function ToolGlyph({ name, className }: { name: string; className?: string }) {
  const Icon = TOOL_ICONS[name] ?? Icons.Tools;
  return <Icon className={className} aria-hidden />;
}
