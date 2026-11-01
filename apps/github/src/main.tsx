// The GitHub package's page: the desktop's own GitHub app (os/apps/github.tsx),
// run alone in the package's window, its tool calls through the window.
import { createRoot } from "react-dom/client";
import { GitHubApp } from "@/components/os/apps/github";
import { bridged } from "../../bridge";
import { startAt } from "../../navigation";

startAt("/github");
bridged();
createRoot(document.getElementById("root")!).render(<GitHubApp />);
