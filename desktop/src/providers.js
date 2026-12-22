// The providers the agent's model can run on, and the question that proves a key before it
// is kept: does the provider know this key, and this model? Asking costs nothing.

const CHECK_MS = 15_000;

const bearer = (key) => ({ authorization: `Bearer ${key}` });

/** Each under the name the server knows it by (vasishta/agent/providers/langchain/model.py).
 *  `setting` is where the server reads its key, and `example` a model of its own. */
const PROVIDERS = {
  openai: {
    name: "OpenAI",
    setting: "VASISHTA_OPENAI_KEY",
    example: "gpt-6-luna",
    keyStart: "sk-",
    keyPage: "https://platform.openai.com/api-keys",
    headers: bearer,
    addresses: (model) => [`https://api.openai.com/v1/models/${encodeURIComponent(model)}`],
  },
  gemini: {
    name: "Gemini",
    setting: "VASISHTA_GEMINI_KEY",
    example: "a Gemini model",
    keyStart: "AIza",
    keyPage: "https://aistudio.google.com/apikey",
    headers: (key) => ({ "x-goog-api-key": key }),
    addresses: (model) => [`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`],
  },
  anthropic: {
    name: "Anthropic",
    setting: "VASISHTA_ANTHROPIC_KEY",
    example: "claude-sonnet-5-6",
    keyStart: "sk-ant-",
    keyPage: "https://console.anthropic.com/settings/keys",
    headers: (key) => ({ "x-api-key": key, "anthropic-version": "2023-06-01" }),
    addresses: (model) => [`https://api.anthropic.com/v1/models/${encodeURIComponent(model)}`],
  },
  openrouter: {
    name: "OpenRouter",
    setting: "VASISHTA_MODEL_KEY",
    example: "deepseek/deepseek-v4.1-flash-1214",
    keyStart: "sk-or-v1-",
    keyPage: "https://openrouter.ai/keys",
    headers: bearer,
    // It tells of a model to anyone, so the key is asked about by itself.
    addresses: (model) => ["https://openrouter.ai/api/v1/key", `https://openrouter.ai/api/v1/models/${encodeURI(model)}/endpoints`],
  },
  ollama: {
    name: "Ollama",
    setting: null, // it runs on this machine and takes no key
    example: "lfm3:1.7b-mlx-bf16",
    headers: () => ({}),
    addresses: (model) => [`http://127.0.0.1:11434/v1/models/${encodeURIComponent(model)}`],
  },
};

const DEFAULT_PROVIDER = "openrouter";

/** The model the server starts on while the user has not chosen one; no turn runs on it. */
export const STARTING_MODEL = `${DEFAULT_PROVIDER}:${PROVIDERS[DEFAULT_PROVIDER].example}`;

/** The setting that holds the key of a `<provider>:<model>`, or null when it needs none. */
export function keySetting(model) {
  const [provider] = model.split(":");
  return PROVIDERS[provider]?.setting ?? null;
}

/** What the splash's form shows of the providers. */
export function choices() {
  const providers = Object.entries(PROVIDERS).map(([id, { name, setting, example, keyStart, keyPage }]) => {
    return { id, name, example, keyStart, keyPage, needsKey: setting !== null };
  });
  return { providers, provider: DEFAULT_PROVIDER };
}

/** Why the provider will not run this model on this key, or null when it will. */
export async function objection({ provider, model, key }) {
  const { name, headers, addresses } = PROVIDERS[provider];
  // A key copied from a page that hides its middle: no header can carry the dots.
  if (/[^\x21-\x7e]/.test(key)) return `This is not a whole ${name} key. Copy it again.`;
  for (const address of addresses(model)) {
    const answer = await ask(address, headers(key));
    if (!answer) return `${name} did not answer. Check that it can be reached, then try again.`;
    if (answer.status === 404) return `${name} has no model named ${model}.`;
    if (!answer.ok) return `${name} refused: ${await reason(answer)}`;
  }
  return null;
}

/** The provider's answer, or null when none came. */
async function ask(address, headers) {
  try {
    return await fetch(address, { headers, signal: AbortSignal.timeout(CHECK_MS) });
  } catch {
    return null;
  }
}

/** The provider's own words for a refusal, or its status when it gave none. */
async function reason(answer) {
  const body = await answer.json().catch(() => null);
  return body?.error?.message ?? `HTTP ${answer.status}`;
}
