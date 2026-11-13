// A search's terms made bold in a snippet, as the search tool's card shows its hits.
/** Terms this short go unemboldened: one- and two-letter matches ("a", "id")
 *  fall in nearly every sentence, and marking them turns the snippet to noise. */
const MIN_BOLD = 3;

function escape(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Embolden the query's terms — whole word, so a query for `message` lights
 *  up `messages` entire rather than leaving a bare `s`. */
export function emphasize(snippet: string, terms: string[]) {
  const wanted = terms.filter((t) => t.length >= MIN_BOLD).map(escape);
  if (wanted.length === 0) return snippet;
  const pattern = new RegExp(`\\b(?:${wanted.join("|")})\\w*`, "gi");
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const match of snippet.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) out.push(snippet.slice(last, at));
    out.push(
      <b key={at} className="font-semibold text-foreground">
        {match[0]}
      </b>,
    );
    last = at + match[0].length;
  }
  out.push(snippet.slice(last));
  return out;
}
