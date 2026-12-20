"""An app's window: its page shown as a native program, its calls made with the user's own sign-in.

Run as `window.py <folder>`, where the folder holds the app's `index.html` and `service.json`.
For an app whose sign-in is a username and a password.
"""

import base64
import json
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gio, GLib, Gtk, WebKit2

#: The page is loaded from an address of the window's own, so no port is opened for it.
SCHEME = "app"
PAGE = f"{SCHEME}://window/index.html"
#: The one address the page sends every call to; in Vasishta's own window the rest tool answers it.
CALLS = "/api/agent/tools/rest"
#: The most a call's body may hold; the page sends small forms.
BODY_BYTES = 1024 * 1024
#: Seconds the app's server is given to answer.
PATIENCE = 30


@dataclass(frozen=True)
class App:
    page: Path
    #: The address of the app's server, as its service file names it.
    server: str


def main() -> None:
    folder = Path(sys.argv[1])
    service = json.loads((folder / "service.json").read_text())
    app = App(page=folder / "index.html", server=service["config"]["url"].rstrip("/"))
    sign_in = asked(app)
    if sign_in is None:
        return
    show(app, sign_in)
    Gtk.main()


def asked(app: App) -> str | None:
    """The `username:password` the server accepts, asked until it does; none when the box is closed."""
    box = Gtk.Dialog(title="Sign in")
    box.add_buttons("Cancel", Gtk.ResponseType.CANCEL, "Sign in", Gtk.ResponseType.OK)
    box.set_default_response(Gtk.ResponseType.OK)
    username = Gtk.Entry(placeholder_text="Username", activates_default=True)
    password = Gtk.Entry(placeholder_text="Password", visibility=False, activates_default=True)
    told = Gtk.Label()
    for part in (username, password, told):
        box.get_content_area().add(part)
    box.show_all()
    sign_in = None
    while sign_in is None and box.run() == Gtk.ResponseType.OK:
        given = f"{username.get_text()}:{password.get_text()}"
        if accepted(app, given):
            sign_in = given
        told.set_text("The username or the password is wrong.")
    box.destroy()
    return sign_in


def accepted(app: App, sign_in: str) -> bool:
    """Whether the server takes the sign-in: a wrong one gets 401 at every address."""
    request = urllib.request.Request(app.server, headers={"Authorization": header(sign_in)})
    try:
        urllib.request.urlopen(request, timeout=PATIENCE)
    except urllib.error.HTTPError as answer:
        return answer.status != 401
    return True


def header(sign_in: str) -> str:
    return "Basic " + base64.b64encode(sign_in.encode()).decode()


def show(app: App, sign_in: str) -> None:
    """The window with the page in it; closing it ends the program."""
    view = WebKit2.WebView()
    view.get_context().register_uri_scheme(SCHEME, asked_for, app, sign_in)
    window = Gtk.Window(default_width=1100, default_height=760)
    window.add(view)
    window.connect("destroy", Gtk.main_quit)
    view.connect("notify::title", titled, window)
    view.load_uri(PAGE)
    window.show_all()


def titled(view: WebKit2.WebView, _changed: object, window: Gtk.Window) -> None:
    window.set_title(view.get_title() or "")


def asked_for(asking: WebKit2.URISchemeRequest, app: App, sign_in: str) -> None:
    """What the page asked its own address for: the page itself, or one call to the server."""
    if asking.get_path() != CALLS:
        answer(asking, app.page.read_bytes(), "text/html")
        return
    call = json.loads(asking.get_http_body().read_bytes(BODY_BYTES, None).get_data())
    threading.Thread(target=called, args=(asking, app, sign_in, call), daemon=True).start()


def called(asking: WebKit2.URISchemeRequest, app: App, sign_in: str, call: dict) -> None:
    """Makes the call away from the window, so the window stays live, and hands back the answer."""
    result = json.dumps(sent(request(app, sign_in, call))).encode()
    GLib.idle_add(answer, asking, result, "application/json")


def request(app: App, sign_in: str, call: dict) -> urllib.request.Request:
    """The request a call asks for, in the fields the rest tool takes, with the sign-in added."""
    path = call["endpoint"]
    for name, value in call["path_params"].items():
        path = path.replace("{" + name + "}", urllib.parse.quote(str(value), safe=""))
    url = app.server + path
    if call["query_params"]:
        url += "?" + urllib.parse.urlencode(call["query_params"])
    headers = {**call["headers"], "Authorization": header(sign_in)}
    body = None
    if "body" in call:
        body = json.dumps(call["body"]).encode()
        headers["Content-Type"] = "application/json"
    return urllib.request.Request(url, body, headers, method=call["method"])


def sent(request: urllib.request.Request) -> dict:
    """What the server answered, in the fields the rest tool answers with; refusals included."""
    try:
        answer = urllib.request.urlopen(request, timeout=PATIENCE)
    except urllib.error.HTTPError as refused:
        answer = refused
    headers = {name.lower(): value for name, value in answer.headers.items()}
    return {"status": answer.status, "headers": headers, "body": json.loads(answer.read() or b"null")}


def answer(asking: WebKit2.URISchemeRequest, content: bytes, kind: str) -> None:
    stream = Gio.MemoryInputStream.new_from_bytes(GLib.Bytes.new(content))
    asking.finish(stream, len(content), kind)


main()
