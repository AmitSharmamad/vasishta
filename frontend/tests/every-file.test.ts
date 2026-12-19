// Every source file loads, so coverage counts the files no other test reaches.
import { expect, test } from "bun:test";
import { Glob } from "bun";
// The app list and the nav import each other; the app list must load first, as it does in the app.
import "@/components/os/apps";

const files = Array.from(new Glob("src/**/*.{ts,tsx}").scanSync(".")).sort();

for (const file of files) {
  test(`${file} loads`, async () => {
    const loaded: object = await import(`../${file}`);
    expect(loaded).toBeDefined();
  });
}
