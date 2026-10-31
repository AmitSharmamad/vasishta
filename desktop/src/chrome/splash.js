// While the web face boots this page waits in the view; if it never comes up,
// the main process reloads it with ?error= and the reason shows here.
const error = new URLSearchParams(location.search).get("error");

if (error) {
  document.body.classList.add("failed");
  document.getElementById("headline").textContent = "Vasishta couldn’t start";
  document.getElementById("note").textContent = "Fix what the log says, then quit and reopen the app.";
  document.getElementById("detail").textContent = error;
}
