// Where a menu, a dialog or a tooltip is drawn: over the workspace it was opened in
// (components/os/workspace.tsx), so one opened where the user is not looking stays there.
// None: over the whole page, as anywhere off the desktop and for the desktop's own bar.
import { createContext } from "react";

export const Layer = createContext<HTMLElement | null>(null);
