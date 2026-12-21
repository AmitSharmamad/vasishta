// The splash's one window on the boot: read its steps as they change, ask for one
// of the fixes the failure offers, and hand over the model the user chose. Given only to the splash, a file:
// page. The web face gets one thing: a picture of a part of its own page, for
// the agent's see (frontend/src/atty/act.ts); the main process checks it is ours.
const { contextBridge, ipcRenderer } = require("electron");

if (location.protocol === "file:") {
  contextBridge.exposeInMainWorld("boot", {
    state: () => ipcRenderer.invoke("boot:state"),
    act: (id) => ipcRenderer.invoke("boot:act", id),
    choose: (chosen) => ipcRenderer.invoke("boot:model", chosen),
    watch: (fn) => ipcRenderer.on("boot:state", (_event, state) => fn(state)),
  });
} else {
  contextBridge.exposeInMainWorld("vasishta", {
    picture: (box) => ipcRenderer.invoke("desktop:picture", box),
  });
}
