// The console's old door. `/chat` carries no session of its own: it sends
// the browser to /chat/new, which renders a fresh chat there. Kept so old bookmarks and any stale
// /chat link still open a fresh chat instead of resuming latest.
import { redirect } from "next/navigation";

export const metadata = { title: "Vasishta — the console" };

// Same as /chat/new: a cached redirect here would pin the browser to one
// minted session, so this stays dynamic too.
export const dynamic = "force-dynamic";

export default async function ChatDoor() {
  redirect("/chat/new");
}
