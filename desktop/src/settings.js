// The packaged app's settings: the .env in its own data folder, which the agent server
// is started with. Made on the first launch; the user's model and key are added to it
// once a provider has accepted them. The shell's environment wins over a line here.
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { app } from "electron";
import { keySetting } from "./providers.js";

const file = () => join(app.getPath("userData"), ".env");

const lines = (settings) => Object.entries(settings).map(([name, value]) => `${name}=${value}\n`).join("");

/** Make the settings the server cannot start without, unless there are some already. */
export function makeSettings(agentUrl) {
  if (existsSync(file())) return;
  const made = {
    // Every secret the user gives is sealed with it, so it is made once and stays.
    VASISHTA_MASTER_KEY: randomBytes(32).toString("base64").replaceAll("+", "-").replaceAll("/", "_"),
    VASISHTA_PUBLIC_URL: agentUrl,
    // The model install.sh runs, on this machine's own Ollama.
    VASISHTA_EMBEDDER_MODEL: "nomic-embed-text-v2-moe",
    VASISHTA_EMBEDDER_URL: "http://127.0.0.1:11434",
  };
  writeFileSync(file(), lines(made), { mode: 0o600 });
}

/** The settings as they stand. A blank line is a setting left unset, as config.py reads it. */
export function settings() {
  const written = existsSync(file()) ? parseEnv(readFileSync(file(), "utf8")) : {};
  const all = Object.entries({ ...written, ...process.env });
  return Object.fromEntries(all.filter(([, value]) => value));
}

/** Whether the settings name a model and hold the key it needs. */
export function modelChosen() {
  const { VASISHTA_MODEL: model, ...rest } = settings();
  if (!model) return false;
  const setting = keySetting(model);
  return setting === null || setting in rest;
}

/** Add the user's model and its key; a line added later wins over an earlier one. */
export function keepModel({ provider, model, key }) {
  const chosen = `${provider}:${model}`;
  const setting = keySetting(chosen);
  appendFileSync(file(), `\n${lines({ VASISHTA_MODEL: chosen, ...(setting ? { [setting]: key } : {}) })}`);
}
