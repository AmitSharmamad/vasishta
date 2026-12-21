// The boot as the splash shows it: a list of steps, each waiting, running, done,
// skipped or failed, with how long it took, and when one fails, what went wrong
// and what can be done about it. Every change sends the whole picture again, so
// a splash that loads late (or reloads) is never behind.

/** A failure the splash can explain: a headline, a line or two of why, the log's
 *  tail, the log itself, and the one fix that applies, if any. */
export class BootError extends Error {
  constructor(headline, { explain = "", note = "", detail = "", log = null, fix = null } = {}) {
    super(detail ? `${headline}\n\n${detail}` : headline);
    this.headline = headline;
    this.explain = explain;
    this.note = note;
    this.detail = detail;
    this.log = log;
    this.fix = fix;
  }
}

/** The splash's view of an error: a BootError as it is, anything else as its message. */
export function failure(err) {
  const known = err instanceof BootError;
  const f = {
    headline: known ? err.headline : "Vasishta couldn’t start",
    explain: known ? err.explain : "Something went wrong while starting. The details below say what.",
    note: known ? err.note : "",
    detail: known ? err.detail : err instanceof Error ? err.message : String(err),
    log: known ? err.log : null,
    fix: known ? err.fix : null,
  };
  f.actions = [
    f.fix ? { id: "fix", label: f.fix.label, primary: true } : { id: "retry", label: "Try again", primary: true },
    ...(f.log ? [{ id: "log", label: "Open log" }] : []),
  ];
  return f;
}

export function progress(send, meta = {}) {
  let steps = [];
  let failed = null;
  let form = null;
  const emit = () => send({ ...meta, steps: steps.map((s) => ({ ...s })), failure: failed, form });
  const find = (id) => {
    let s = steps.find((x) => x.id === id);
    if (!s) steps.push((s = { id, label: id, state: "wait" }));
    return s;
  };

  return {
    /** The steps this boot will take, in order, all waiting. */
    plan(list) {
      steps = list.map(({ id, label }) => ({ id, label, state: "wait" }));
      failed = null;
      emit();
    },
    /** Rename a step once its details are known (the port it took). */
    label(id, label) {
      find(id).label = label;
      emit();
    },
    /** Show the form with these choices, or none to take it away. */
    ask(choices) {
      form = choices;
      emit();
    },
    /** Mark a step running and leave it so (the last one: the window moves on). */
    begin(id) {
      Object.assign(find(id), { state: "run", startedAt: Date.now() });
      emit();
    },
    /** A step not needed this time, and why. */
    skip(id, note = "") {
      Object.assign(find(id), { state: "skip", note });
      emit();
    },
    /** Run one step: running while fn runs, then done, or failed with the rest skipped. */
    async run(id, fn) {
      const s = find(id);
      const startedAt = Date.now();
      Object.assign(s, { state: "run", startedAt });
      emit();
      try {
        const out = await fn();
        Object.assign(s, { state: "ok", ms: Date.now() - startedAt });
        emit();
        return out;
      } catch (err) {
        Object.assign(s, { state: "fail", ms: Date.now() - startedAt, note: err instanceof BootError ? err.note : "" });
        for (const x of steps) if (x.state === "wait") x.state = "skip";
        emit();
        throw err;
      }
    },
    fail(f) {
      failed = f;
      // A failure outside any step lands on the step it stopped before.
      const at = steps.find((x) => x.state === "run") ?? (steps.some((x) => x.state === "fail") ? null : steps.find((x) => x.state === "wait"));
      if (at) Object.assign(at, { state: "fail", note: f.note ?? "" });
      for (const x of steps) if (x.state === "wait" || x.state === "run") x.state = "skip";
      emit();
    },
  };
}
