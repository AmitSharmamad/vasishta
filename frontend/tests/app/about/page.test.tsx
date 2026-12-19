// The About page shows this app's version and the model the server runs.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { answer, json } from "../../fetch";
import { resolved } from "../server";
import AboutPage from "@/app/about/page";

test("the page shows the model the server runs", async () => {
  answer("/settings", json({ model: "openrouter:deepseek/v4" }));
  render(await resolved(<AboutPage />));
  expect(screen.getAllByText(/deepseek/).length).toBeGreaterThan(0);
});
