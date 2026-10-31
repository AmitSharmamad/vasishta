// The search leaf keeps all its state in the URL — the query and the page —
// so every view is linkable and the back button is the history. A result is
// its own page (`/search/doc/<id>`), carrying `?q=&page=` so it can walk back
// to the exact results it came from.
export function docHref({
  id,
  q,
  page,
}: {
  id: string;
  q?: string;
  page?: number;
}): string {
  const path = encodeURIComponent(id);
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page && page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/search/doc/${path}${query ? `?${query}` : ""}`;
}

export function searchHref({
  q,
  page,
  doc,
  services,
}: {
  q: string;
  page?: number;
  /** With a doc, the href is that document's own page. */
  doc?: string;
  /** Narrowed to these services, any of them, in this order. */
  services?: string[];
}): string {
  if (doc) return docHref({ id: doc, q, page });
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (services?.length) params.set("services", services.join(","));
  if (page && page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/search?${query}` : "/search";
}

/** A hit's title: what search matched on, as the protocol wrote it. */
export function hitTitle(hit: { searchable: string }): string {
  return hit.searchable;
}
