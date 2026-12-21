// The Store's packages: the test apps are listed from their own catalog, apart from the marketplace's, and one is downloaded and checked as it is installed.
import { createHash } from "node:crypto";
import { expect, test } from "bun:test";
import { catalog, kept } from "@/lib/store";
import { answer, asked, json } from "../fetch";

const DIST = "/AmitSharmamad/vasishta-apps/main/dist";
const FILE = "the bank package";
const BANK = {
  name: "bank",
  version: "1.0.0",
  description: "Linden Bank: accounts and payments.",
  service: { auth: "oauth", documents: 12 },
  app: { opens: ["bank.example"], default_for: [] },
  file: "bank-1.0.0.agent",
  bytes: FILE.length,
  sha256: `sha256:${createHash("sha256").update(FILE).digest("hex")}`,
};
const NOTION = { ...BANK, name: "notion", description: "Notion: pages.", app: null, file: "dist/notion-1.0.0.agent" };

test("the test apps are listed from their own catalog and marked, the marketplace's are not", async () => {
  answer(`${DIST}/catalog.json`, json({ packages: [BANK] }));
  answer("/marketplace", json({ packages: [NOTION] }));
  const listed = (await catalog()).filter((pkg) => pkg.name === "bank" || pkg.name === "notion");
  expect(listed.map((pkg) => [pkg.name, pkg.test ?? false])).toEqual([
    ["bank", true],
    ["notion", false],
  ]);
});

test("with no catalog to read, there are no test apps", async () => {
  answer("/marketplace", json({ packages: [NOTION] }));
  expect((await catalog()).some((pkg) => pkg.test)).toBe(false);
});

test("a test app is downloaded when it is installed, and kept in the sandbox", async () => {
  answer(`${DIST}/catalog.json`, json({ packages: [BANK] }));
  answer(`${DIST}/bank-1.0.0.agent`, new Response(FILE));
  answer("POST /files", json({ path: "/files/bank.agent" }));
  expect(await kept("bank")).toBe("/files/bank.agent");
  expect(asked.at(-1)!.url).toEndWith("/files?name=bank-1.0.0.agent");
});

test("a downloaded file that is not the one the catalog lists is refused", async () => {
  answer(`${DIST}/catalog.json`, json({ packages: [BANK] }));
  answer(`${DIST}/bank-1.0.0.agent`, new Response("another file"));
  expect(kept("bank")).rejects.toThrow("bank-1.0.0.agent is not the file the catalog lists");
});
