// The request guard. A page without the agent's sign-in cookie goes to the
// front page, which offers the sign-in and keeps where the visitor was headed
// (`?next=`); the front page and the door itself stay open. /api
// calls are not redirected: the agent's server answers them, 401 without the
// cookie. A mutating /api call from another site is refused before it goes
// anywhere.
import { NextResponse, type NextRequest } from "next/server";

/** The cookie the agent's server sets at sign-in (lib/agent.ts COOKIE). */
const COOKIE = "vasishta";
const OPEN = ["/", "/login", "/setup"];

function open(pathname: string): boolean {
  return OPEN.some((path) => pathname === path || (path !== "/" && pathname.startsWith(`${path}/`)));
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
  if (pathname.startsWith("/api/") || open(pathname) || request.cookies.has(COOKIE)) {
    return NextResponse.next();
  }
  const home = new URL("/", request.url);
  home.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(home);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|svg|ico|woff2?)$).*)"],
};
