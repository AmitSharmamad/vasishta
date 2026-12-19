// The Webhook tool page: what to listen to, what each event does, and the service's register call.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { WebhookTool } from "@/components/tools/webhook";

test("the webhook page asks for a label, starts on Notify me, and registers by POST", () => {
  render(<WebhookTool />);
  expect(screen.getByRole("textbox", { name: "Label" }).getAttribute("placeholder")).toBe("new issues on my repo");
  expect(screen.getByRole("textbox", { name: "Message" })).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Method" }).textContent).toBe("POST");
  expect(screen.getByRole("button", { name: "Create webhook" })).toBeTruthy();
});

test("Run code shows the code box and the permission mode", () => {
  render(<WebhookTool />);
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Run code" }), { button: 0 });
  expect(screen.getByRole("textbox", { name: "Code" })).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Permission" }).textContent).toBe("Manual: ask before every call");
});
