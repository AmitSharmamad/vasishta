// The Google Calendar package's page: its app (App.tsx), run alone in the
// package's window, its tool calls through the window.
import { createRoot } from "react-dom/client";
import { CalendarApp } from "./App";
import { bridged } from "../../bridge";
import { startAt } from "../../navigation";

startAt("/google-calendar");
bridged();
createRoot(document.getElementById("root")!).render(<CalendarApp />);
