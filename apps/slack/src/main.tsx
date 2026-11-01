// The Slack package's page: its app (App.tsx), run alone in the package's
// window, its tool calls through the window.
import { createRoot } from "react-dom/client";
import { SlackApp } from "./App";
import { bridged } from "../../bridge";
import { startAt } from "../../navigation";

startAt("/slack");
bridged();
createRoot(document.getElementById("root")!).render(<SlackApp />);
