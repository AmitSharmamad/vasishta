// The request guard. For now the desktop (/os) is the only page: every other
// page goes to it, a chat as the desktop's chat and the rest as the window
// that shows it (`?open=`). The desktop signs a visitor in itself (its login
// screen), so it stays open; so does /setup, the first-run door. /api
// calls are not redirected: the agent's server answers them, 401 without the
// cookie. A mutating /api call from another site is refused before it goes
// anywhere.
import { NextResponse, type NextRequest } from "next/server";

const OPEN = ["/os", "/setup", "/manifest.webmanifest"];

function open(pathname: string): boolean {
  return OPEN.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/** Where a hidden page lands on the desktop (components/os/links.ts routeOf, on the server). */
function onDesktop(pathname: string, search: string): string {
  if (pathname === "/" || pathname === "/login" || pathname === "/chat" || pathname === "/chat/new") return "/os";
  if (pathname.startsWith("/chat/") && !pathname.endsWith("/review")) {
    return `/os?chat=${encodeURIComponent(decodeURIComponent(pathname.slice("/chat/".length)))}`;
  }
  return `/os?open=${encodeURIComponent(`${pathname}${search}`)}`;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const mutating = !["GET", "HEAD", "OPTIONS"].includes(request.method);
  if (mutating && pathname.startsWith("/api/")) {
    const site = request.headers.get("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") {
      return NextResponse.json({ detail: "cross-site request refused" }, { status: 403 });
    }
  }
  if (pathname.startsWith("/api/") || open(pathname)) return NextResponse.next();
  return NextResponse.redirect(new URL(onDesktop(pathname, search), request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|svg|ico|woff2?|wav|json)$).*)"],
};
