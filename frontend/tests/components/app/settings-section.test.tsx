// Settings sections are named and labelled by their heading; values sit in rows with an optional action.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { SettingsGroup, SettingsSection, ValueList, ValueRow } from "@/components/app/settings-section";

test("a section with an id is labelled by its heading and shows its line", () => {
  render(
    <SettingsSection id="model" title="Model" description="Which model answers.">
      <p>Claude</p>
    </SettingsSection>,
  );
  const section = screen.getByRole("region", { name: "Model" });
  expect(section.id).toBe("model");
  expect(screen.getByRole("heading", { level: 2, name: "Model" }).id).toBe("model-title");
  expect(screen.getByText("Which model answers.")).toBeTruthy();
});

test("a section inside a group uses a third level heading and has no label without an id", () => {
  render(
    <SettingsGroup title="Server" note="Read from the server.">
      <SettingsSection level={3} title="Port">
        <p>8000</p>
      </SettingsSection>
    </SettingsGroup>,
  );
  expect(screen.getByRole("heading", { level: 2, name: "Server" })).toBeTruthy();
  expect(screen.getByText("Read from the server.")).toBeTruthy();
  const heading = screen.getByRole("heading", { level: 3, name: "Port" });
  expect(heading.id).toBe("");
});

test("a group without a note shows only its name", () => {
  const { container } = render(
    <SettingsGroup title="Console">
      <p>Body</p>
    </SettingsGroup>,
  );
  expect(container.querySelectorAll("p").length).toBe(1);
});

test("a value row shows its label, its value and its action", () => {
  render(
    <ValueList>
      <ValueRow label="Address" action={<button type="button">Copy</button>}>
        http://127.0.0.1:8000
      </ValueRow>
      <ValueRow label="Version">1.0</ValueRow>
    </ValueList>,
  );
  expect(screen.getByText("Address").tagName).toBe("DT");
  expect(screen.getByText("http://127.0.0.1:8000")).toBeTruthy();
  expect(screen.getAllByRole("button").length).toBe(1);
});
