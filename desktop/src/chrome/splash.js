// While the web face boots this page shows it as a boot log: one line a step,
// each waiting, running, done, skipped or failed, with its time. When a step
// fails the reason shows under the log, with the fix that applies. The main
// process sends the whole picture on every change (window.boot, from
// splash-preload.cjs); without it the page just says it is starting. On a first
// launch the last steps wait on the form: the provider, the model and its key.
const $ = (id) => document.getElementById(id);
const BADGE = { wait: "[      ]", run: "[  ··  ]", ok: "[  OK  ]", skip: "[ SKIP ]", fail: "[ FAIL ]" };
const home = (path) => path.replace(/^\/(Users|home)\/[^/]+/, "~");
const seconds = (ms) => `${(ms / 1000).toFixed(2)}s`;
// The step that waits on the user, whose time says nothing.
const WAITS = "model";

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
  const timed = ms != null && step.state !== "skip" && step.state !== "wait" && step.id !== WAITS;
  time.textContent = timed ? seconds(ms) : "";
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

const provider = () => current.form.providers.find((one) => one.id === $("provider").value);

/** The model and key fields as the chosen provider needs them. */
function showProvider() {
  const { name, example, keyStart, keyPage, needsKey } = provider();
  $("model").placeholder = example;
  $("keyed").hidden = !needsKey;
  $("stays").hidden = !needsKey;
  $("key").required = needsKey;
  $("key").value = "";
  $("keylabel").textContent = `${name} key`;
  $("key").placeholder = `${keyStart}…`;
  $("keypage").href = keyPage ?? "";
  $("refusal").hidden = true;
}

/** Fill the form and show it, or take it away; what the user typed is left as it is. */
function renderForm(form) {
  const first = form && $("choose").hidden;
  $("choose").hidden = !form;
  if (!first) return;
  $("provider").replaceChildren(...form.providers.map(({ id, name }) => new Option(name, id)));
  $("provider").value = form.provider;
  showProvider();
  $("model").focus();
}

/** Hand the choice to the main process, which asks the provider and keeps it or says why not. */
async function choose(event) {
  event.preventDefault();
  $("refusal").hidden = true;
  $("check").disabled = true;
  $("check").textContent = "Checking…";
  const chosen = { provider: provider().id, model: $("model").value.trim(), key: $("key").value.trim() };
  const out = await window.boot.choose(chosen).catch((err) => ({ error: String(err) }));
  $("check").disabled = false;
  $("check").textContent = "Check and continue";
  $("refusal").hidden = !out.error;
  $("refusal").textContent = out.error ?? "";
}

function render(state) {
  current = state;
  if (!state) return;
  const { steps, failure, form } = state;
  renderForm(form);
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
    : form
      ? "Waiting for a model and its key"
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
  $("provider").addEventListener("change", showProvider);
  $("choose").addEventListener("submit", choose);
  $("quit").addEventListener("click", () => window.boot.act("quit"));
  // The running step's clock.
  setInterval(() => {
    if (current?.steps.some((s) => s.state === "run")) for (const s of current.steps) if (s.state === "run") row(s);
  }, 100);
}
