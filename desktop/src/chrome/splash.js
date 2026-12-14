// While the web face boots this page shows it as a boot log: one line a step,
// each waiting, running, done, skipped or failed, with its time. When a step
// fails the reason shows under the log, with the fix that applies. The main
// process sends the whole picture on every change (window.boot, from
// splash-preload.cjs); without it the page just says it is starting.
const $ = (id) => document.getElementById(id);
const BADGE = { wait: "[      ]", run: "[  ··  ]", ok: "[  OK  ]", skip: "[ SKIP ]", fail: "[ FAIL ]" };
const home = (path) => path.replace(/^\/(Users|home)\/[^/]+/, "~");
const seconds = (ms) => `${(ms / 1000).toFixed(2)}s`;

let current = null;
let detailOpen = false;
let busy = false;
const rows = new Map();

function row(step) {
  let li = rows.get(step.id);
  if (!li) {
    li = document.createElement("li");
    for (const part of ["badge", "label", "time", "note"]) {
      const span = document.createElement("span");
      span.className = part;
      li.append(span);
    }
    rows.set(step.id, li);
  }
  const [badge, label, time, note] = li.children;
  li.className = step.state;
  badge.textContent = BADGE[step.state] ?? BADGE.wait;
  label.textContent = step.label;
  label.title = step.label;
  const ms = step.state === "run" ? Date.now() - step.startedAt : step.ms;
  time.textContent = ms != null && step.state !== "skip" && step.state !== "wait" ? seconds(ms) : "";
  note.textContent = step.note ? `└ ${step.note}` : "";
  note.hidden = !step.note;
  return li;
}

function button(label, kind, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  if (kind) b.className = kind;
  b.addEventListener("click", onClick);
  return b;
}

async function act(id) {
  if (busy) return;
  busy = true;
  render(current);
  const out = await window.boot.act(id).catch((err) => ({ error: String(err) }));
  busy = false;
  $("oops").hidden = !out?.error;
  $("oops").textContent = out?.error ?? "";
  render(current);
}

function render(state) {
  current = state;
  if (!state) return;
  const { steps, failure } = state;
  document.body.classList.toggle("failed", Boolean(failure));
  $("version").textContent = `v${state.version} · ${state.mode}`;

  const list = $("steps");
  list.hidden = steps.length === 0;
  list.replaceChildren(...steps.map(row));
  for (const id of rows.keys()) if (!steps.some((s) => s.id === id)) rows.delete(id);

  const done = steps.filter((s) => s.state === "ok" || s.state === "skip").length;
  const pct = steps.length ? Math.round((done / steps.length) * 100) : 0;
  $("bar").style.width = `${failure ? Math.max(pct, 4) : pct}%`;
  $("pct").textContent = `${pct}%`;
  const running = steps.find((s) => s.state === "run");
  const failedAt = steps.findIndex((s) => s.state === "fail");
  $("phase").textContent = failure
    ? failedAt >= 0
      ? `Stopped at step ${failedAt + 1} of ${steps.length}`
      : "Stopped"
    : running
      ? `${running.label}…`
      : "Starting Vasishta…";

  $("problem").hidden = !failure;
  $("copy").hidden = false;
  $("log").textContent = failure?.log ? `Log: ${home(failure.log)}` : "";
  $("dot").hidden = !failure?.log;
  if (!failure) {
    detailOpen = false;
    $("oops").hidden = true;
    return;
  }
  $("headline").textContent = failure.headline;
  $("explain").textContent = failure.explain;
  $("detail").textContent = failure.detail;
  $("detail").hidden = !(failure.detail && detailOpen);
  const actions = failure.actions.map((a) => {
    const b = button(busy && a.primary ? "Working…" : a.label, a.primary ? "primary" : "", () => act(a.id));
    b.disabled = busy;
    return b;
  });
  if (failure.detail) {
    actions.push(
      button(detailOpen ? "Hide details" : "Show details", "quiet", () => {
        detailOpen = !detailOpen;
        render(current);
      }),
    );
  }
  $("actions").replaceChildren(...actions);
}

if (window.boot) {
  window.boot.watch(render);
  window.boot.state().then((state) => current ?? render(state));
  $("copy").addEventListener("click", async () => {
    await window.boot.act("copy");
    $("copy").textContent = "Copied";
    setTimeout(() => ($("copy").textContent = "Copy diagnostics"), 1500);
  });
  // The running step's clock.
  setInterval(() => {
    if (current?.steps.some((s) => s.state === "run")) for (const s of current.steps) if (s.state === "run") row(s);
  }, 100);
}
