// The general settings page: this browser's choices, the users for the admin, and the server's setup read-only.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { answer, json } from "../../../fetch";
import { resolved } from "../../server";
import SettingsPage from "@/app/admin/settings/page";

const SETTINGS = {
  model: "openrouter:deepseek/v4",
  models: [],
  model_key: "…cdef",
  embedder_model: "embed",
  embedder_url: "http://embed",
  embedder_key: null,
  judge_model: null,
  judge_url: null,
  judge_key: null,
  public_url: "https://vasishta.test",
  address: "0.0.0.0",
  port: 8000,
  files: "/files",
  out: "/out",
  dsn: "postgres://db",
  master_key: true,
  sandbox: "sandbox:latest",
  sandbox_timeout_s: 30,
  sandbox_output_chars: 2000,
  response_chars: 4000,
  window_tokens: 1000,
  inject: true,
  body_bytes: 2 * 1024 * 1024,
  spec_bytes: 512 * 1024,
  event_bytes: 1024,
};

async function page() {
  render(await resolved(<SettingsPage />));
}

test("the server's setup reads back with its secrets masked", async () => {
  answer("/settings", json(SETTINGS));
  answer("/me", json({ id: "u1", username: "amit", name: "Amit", admin: false, expires_at: "" }));
  await page();
  expect(screen.getByText("openrouter:deepseek/v4")).toBeTruthy();
  expect(screen.getByText("…cdef")).toBeTruthy();
  expect(screen.getByText("0.0.0.0:8000")).toBeTruthy();
  expect(screen.getByText("2 MB")).toBeTruthy();
  expect(screen.getByText("512 KB")).toBeTruthy();
  expect(screen.getByText("30s")).toBeTruthy();
  expect(screen.queryByText("Who can sign in")).toBeNull();
});

test("the admin sees who can sign in", async () => {
  answer("/settings", json(SETTINGS));
  answer("/me", json({ id: "u1", username: "amit", name: "Amit", admin: true, expires_at: "" }));
  answer("/users", json([{ id: "u1", username: "amit", name: "Amit", created_at: "2026-12-01T00:00:00Z" }, { id: "u2", username: "ravi", name: "Ravi", created_at: "2026-12-02T00:00:00Z" }]));
  await page();
  expect(screen.getByText("Who can sign in")).toBeTruthy();
  expect(screen.getByText("ravi")).toBeTruthy();
});

test("users that cannot be read show the error in their place", async () => {
  answer("/settings", json(SETTINGS));
  await page();
  expect(screen.getByText("Couldn’t load the users.")).toBeTruthy();
});

test("a server that does not answer still shows this browser's choices", async () => {
  await page();
  expect(screen.getByText("Couldn’t load the server’s settings.")).toBeTruthy();
  expect(screen.getByText("Chat view")).toBeTruthy();
});
