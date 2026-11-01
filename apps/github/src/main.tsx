// The GitHub package's page: its app (App.tsx), run alone in the package's
// window, its tool calls through the window.
import { createRoot } from "react-dom/client";
import { GitHubApp } from "./App";
import { bridged } from "../../bridge";
import { startAt } from "../../navigation";

startAt("/github");
bridged();
createRoot(document.getElementById("root")!).render(<GitHubApp />);
