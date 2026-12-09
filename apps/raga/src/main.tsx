// The Raga package's page: its app (App.tsx), run alone in the package's window,
// the song the window was opened on handed in by it (opened.ts).
import { createRoot } from "react-dom/client";
import { RagaApp } from "./App";
import { listened } from "./opened";
import { bridged } from "../../bridge";
import { startAt } from "../../navigation";

startAt("/raga");
listened();
bridged();
createRoot(document.getElementById("root")!).render(<RagaApp />);
