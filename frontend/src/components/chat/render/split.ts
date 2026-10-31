// An answer's text split into the prose the user reads and the SpecStream
// lines the chat draws: one RFC 6902 patch per line, as json-render's inline
// mode writes them. No library import here, so the chat bundle decides from
// this file alone whether to load the renderer. A line is a patch when it
// parses as a JSON object carrying a string `op` and `path`; a code fence
// wrapped around patch lines is dropped with them (models fence JSON by
// habit); every other line is prose. While the answer streams, a last line
// that has begun as a patch but not finished is held back from both.

export type Split = { prose: string; patches: string[] };

const FENCE = /^```/;

export function isPatchLine(line: string): boolean {
  const t = line.trim();
  if (t[0] !== "{" || !t.endsWith("}")) return false;
  try {
    const o = JSON.parse(t);
    return o !== null && typeof o === "object" && typeof o.op === "string" && typeof o.path === "string";
  } catch {
    return false;
  }
}

/** A line the model has started as a patch but not closed yet. */
function isPartialPatch(line: string): boolean {
  const t = line.trim();
  return t[0] === "{" && !t.endsWith("}") && /^\{\s*"op"/.test(t);
}

export function splitAnswer(text: string, live: boolean): Split {
  const lines = text.split("\n");
  // A streaming answer's unfinished last line: a half-written patch waits;
  // half-written prose still shows.
  if (live && !text.endsWith("\n") && lines.length && isPartialPatch(lines[lines.length - 1]!)) lines.pop();
  const kind = lines.map((line) => (isPatchLine(line) ? "patch" : FENCE.test(line.trim()) ? "fence" : "prose"));
  const prose: string[] = [];
  const patches: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (kind[i] === "patch") {
      patches.push(line.trim());
      continue;
    }
    if (kind[i] === "fence") {
      // A fence beside patch lines belongs to them: the next or previous
      // non-blank line is a patch.
      let next = i + 1;
      while (next < lines.length && lines[next]!.trim() === "") next++;
      let prev = i - 1;
      while (prev >= 0 && lines[prev]!.trim() === "") prev--;
      if (kind[next] === "patch" || kind[prev] === "patch") continue;
    }
    prose.push(line);
  }
  return { prose: prose.join("\n").trim(), patches };
}
