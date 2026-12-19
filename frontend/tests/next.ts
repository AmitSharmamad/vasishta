// A stand-in Next.js router and cookie jar: the router records where the code asked to go.
export const routerState = {
  pathname: "/",
  search: "",
  params: {} as Record<string, string>,
};

const pushed: string[] = [];

export const router = {
  pushed,
  push: (to: string) => {
    pushed.push(to);
  },
  replace: (to: string) => {
    pushed.push(to);
  },
  back: () => {},
  forward: () => {},
  refresh: () => {},
  prefetch: () => Promise.resolve(),
};

/** The cookies a server component reads through `next/headers`. */
export const cookieJar = new Map<string, string>();
