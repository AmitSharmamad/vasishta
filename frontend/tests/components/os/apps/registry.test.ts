// Each app is declared once with what it opens; an installed app opens at its own address.
import { expect, test } from "bun:test";
import { REGISTRY, appAddress } from "@/components/os/apps/registry";

test("a desktop app opens at its own address, a package under /apps", () => {
  expect(appAddress("Gallery")).toBe("/gallery");
  expect(appAddress("My App")).toBe("/apps/My%20App");
});

test("an app is the default only for types it opens", () => {
  for (const entry of REGISTRY) {
    for (const type of entry.defaultFor) expect(entry.opens).toContain(type);
  }
});
