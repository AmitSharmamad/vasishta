// The world's client tools as the user reaches them: the same seven the agent
// calls, each with its own page under /tools. One entry per tool, in the order
// a call travels — set a service up, call it, listen to it, run code beside it.
import { TOOL_ICONS } from "@/components/chat/tool-icons";
import { type IconType } from "@/lib/icons";

export type ToolEntry = {
  name: string;
  title: string;
  line: string;
  Icon: IconType;
};

export const TOOLS: ToolEntry[] = [
  {
    name: "install",
    title: "Install",
    line: "Add services from their OpenAPI documents, one or many at once.",
    Icon: TOOL_ICONS.install,
  },
  {
    name: "update",
    title: "Update",
    line: "Replace an installed service's operations from a new OpenAPI document.",
    Icon: TOOL_ICONS.update,
  },
  {
    name: "uninstall",
    title: "Uninstall",
    line: "Remove services, one or many at once.",
    Icon: TOOL_ICONS.uninstall,
  },
  {
    name: "rest",
    title: "REST",
    line: "Find an operation, read its docs, and call it with your credentials.",
    Icon: TOOL_ICONS.rest,
  },
  {
    name: "webhook",
    title: "Webhook",
    line: "Get a message or run code when something happens on a service.",
    Icon: TOOL_ICONS.webhook,
  },
  {
    name: "bash",
    title: "Bash",
    line: "A shell in the sandbox. No network, and your mounted folders are read-only.",
    Icon: TOOL_ICONS.bash,
  },
  {
    name: "python",
    title: "Python",
    line: "A notebook cell in the sandbox. Run code and see its output and files.",
    Icon: TOOL_ICONS.python,
  },
];

export function toolNamed(name: string): ToolEntry | undefined {
  return TOOLS.find((t) => t.name === name);
}
