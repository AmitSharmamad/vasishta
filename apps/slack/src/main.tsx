// The Slack package's page: the desktop's own Slack app (os/apps/slack.tsx),
// run alone in the package's window, its tool calls through the window.
import { createRoot } from "react-dom/client";
import { SlackApp } from "@/components/os/apps/slack";
import { bridged } from "../../bridge";
import { startAt } from "../../navigation";

startAt("/slack");
bridged();
createRoot(document.getElementById("root")!).render(<SlackApp />);
