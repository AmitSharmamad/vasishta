// The shell draws the rail beside a page only for a signed-in user off the doors, and the burger folds it.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NavToggle, Shell } from "@/components/vasishta/shell";
import { routerState } from "../../next";

function show(signedIn: boolean) {
  return render(
    <TooltipProvider>
      <NavToggle />
      <Shell signedIn={signedIn}>
        <p>The page</p>
      </Shell>
    </TooltipProvider>,
  );
}

test("signed out, the page stands alone without the rail", () => {
  show(false);
  expect(screen.getByText("The page")).toBeDefined();
  expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
});

test("the sign-in, set-up and desktop pages stand outside the rail", () => {
  for (const path of ["/login", "/setup", "/setup/two", "/os", "/os/x"]) {
    routerState.pathname = path;
    const { unmount } = show(true);
    expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
    unmount();
  }
});

test("signed in, the rail stands beside the page, and the burger folds and opens it", () => {
  routerState.pathname = "/memories";
  show(true);
  expect(screen.getByRole("navigation", { name: "Primary" }).className).toContain("w-60");
  fireEvent.click(screen.getByRole("button", { name: "Collapse navigation" }));
  expect(screen.getByRole("navigation", { name: "Primary" }).className).toContain("w-16");
  expect(localStorage.getItem("vasishta:nav-open")).toBe("0");
  fireEvent.click(screen.getByRole("button", { name: "Expand navigation" }));
  expect(screen.getByRole("navigation", { name: "Primary" }).className).toContain("w-60");
  fireEvent.click(screen.getByRole("button", { name: "Close navigation" }));
  expect(screen.getByRole("navigation", { name: "Primary" }).className).toContain("w-16");
  fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
  expect(screen.getByRole("navigation", { name: "Primary" }).className).toContain("w-60");
});

test("a settings page has the settings' own nav beside it", () => {
  routerState.pathname = "/appearance";
  show(true);
  const settings = screen.getByRole("navigation", { name: "Settings" });
  expect(settings.textContent).toContain("General");
  expect(screen.getByRole("link", { name: "Appearance" }).getAttribute("aria-current")).toBe("page");
});
