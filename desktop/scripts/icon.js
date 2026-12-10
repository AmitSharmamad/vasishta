// assets/icon.svg → build/icon.png at 1024², rasterised by Chromium itself (run
// under electron) in one canvas draw — a captured page paints in tiles, and the
// tiles would band a gradient.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BrowserWindow, app } from "electron";

const ROOT = join(import.meta.dirname, "..");
const SIZE = 1024;

app.dock?.hide();
app.whenReady().then(async () => {
  const svg = readFileSync(join(ROOT, "assets", "icon.svg")).toString("base64");
  const win = new BrowserWindow({ show: false });
  await win.loadURL("data:text/html,<!doctype html>");
  const png = await win.webContents.executeJavaScript(`
    new Promise((done, fail) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = c.height = ${SIZE};
        c.getContext("2d").drawImage(img, 0, 0, ${SIZE}, ${SIZE});
        done(c.toDataURL("image/png").split(",")[1]);
      };
      img.onerror = () => fail(new Error("icon.svg did not load"));
      img.src = "data:image/svg+xml;base64,${svg}";
    })
  `);
  mkdirSync(join(ROOT, "build"), { recursive: true });
  writeFileSync(join(ROOT, "build", "icon.png"), Buffer.from(png, "base64"));
  app.quit();
});
