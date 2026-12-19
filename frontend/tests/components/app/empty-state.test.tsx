// The two quiet states: nothing to list, and the agent's server out of reach.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { EmptyState, ErrorState } from "@/components/app/empty-state";

test("an empty state says what is missing, what to do, and offers the action", () => {
  render(
    <EmptyState title="No memories yet" description="Ask the agent to remember something." action={<button type="button">New</button>} />,
  );
  expect(screen.getByText("No memories yet")).toBeTruthy();
  expect(screen.getByText("Ask the agent to remember something.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "New" })).toBeTruthy();
});

test("an empty state with a title alone draws only the title", () => {
  const { container } = render(<EmptyState title="Nothing here" />);
  expect(container.querySelectorAll("p").length).toBe(1);
  expect(screen.queryByRole("button")).toBeNull();
});

test("an error state names where the agent's server should be when no hint is given", () => {
  render(<ErrorState message="Connection refused" />);
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("Couldn’t reach the agent’s server.");
  expect(alert.textContent).toContain("Connection refused");
  expect(alert.textContent).toContain("VASISHTA_AGENT_URL");
});

test("an error state shows its own title, hint and way back", () => {
  render(
    <ErrorState title="Refused." message="No key" hint="Add a key in Settings." action={<button type="button">Try again</button>} />,
  );
  expect(screen.getByText("Refused.")).toBeTruthy();
  expect(screen.getByText("Add a key in Settings.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
});
