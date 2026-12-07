// The world's client tools as the user reaches them: the same seven the agent
// calls, each with its own page under /tools. One entry per tool, in the order
// a call travels — set a service up, call it, listen to it, run code beside it.
import { Icons, type IconType } from "@/lib/icons";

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
    Icon: Icons.Add,
  },
  {
    name: "update",
    title: "Update",
    line: "Replace an installed service's operations from a new OpenAPI document.",
    Icon: Icons.Revise,
  },
  {
    name: "uninstall",
    title: "Uninstall",
    line: "Remove services, one or many at once.",
    Icon: Icons.Delete,
  },
  {
    name: "rest",
    title: "REST",
    line: "Find an operation, read its docs, and call it with your credentials.",
    Icon: Icons.Rest,
  },
  {
    name: "webhook",
    title: "Webhook",
    line: "Get a message or run code when something happens on a service.",
    Icon: Icons.Webhook,
  },
  {
    name: "bash",
    title: "Bash",
    line: "A shell in the sandbox. No network, and your mounted folders are read-only.",
    Icon: Icons.Bash,
  },
  {
    name: "python",
    title: "Python",
    line: "A notebook cell in the sandbox. Run code and see its output and files.",
    Icon: Icons.FileCode,
  },
];

export function toolNamed(name: string): ToolEntry | undefined {
  return TOOLS.find((t) => t.name === name);
}
