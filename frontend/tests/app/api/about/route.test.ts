// The About modal's facts: this app's version, the agent's model when the server answers, and the interface.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { answer, json } from "../../../fetch";
import { GET } from "@/app/api/about/route";
import pkg from "../../../../package.json";

test("the facts carry the app's version and the model the server runs", async () => {
  answer("/settings", json({ model: "openrouter:deepseek/v4" }));
  const facts = await (await GET()).json();
  expect(facts.version).toBe(pkg.version);
  expect(facts.model).toBe("openrouter:deepseek/v4");
  expect(facts.interface).toStartWith("Next.js ");
});

test("a server that does not answer leaves the model unknown", async () => {
  const facts = await (await GET()).json();
  expect(facts.model).toBeNull();
});
