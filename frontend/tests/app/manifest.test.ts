// The web app's manifest: its name, where it starts, and its icons.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import manifest from "@/app/manifest";

test("the app starts at a new chat, standalone, with two icons", () => {
  const read = manifest();
  expect(read.name).toBe("Vasishta");
  expect(read.start_url).toBe("/chat/new");
  expect(read.display).toBe("standalone");
  expect(read.icons?.map((icon) => icon.sizes)).toEqual(["192x192", "512x512"]);
});
