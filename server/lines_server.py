"""Lines: the local server of the life timeline.

Two ports, one process, one SQLite store (store.py):
  API  127.0.0.1:8771  the app, through Vite's proxy (which adds the owner's key). Never tunnelled.
  MCP  127.0.0.1:8772  agents (Claude Code, Codex, the dot through an OpenAI Secure MCP Tunnel).
Every request carries "Authorization: Bearer <key>"; the key names an identity; every change is audited
with it. Changes go out as MCP resource updates (local agents) and, batched, as MCP Events to the dot
(app.message.created, channel "lines", through dots-bridge, like the Telegram plugin).

LINES_MODE=demo runs the launch demo instead: data/demo.db, ports 8781/8782, app on 5180.

Run with the dots-bridge venv (no other dependencies):
  ../bridge/dots-bridge/.venv/bin/python server/lines_server.py                serve
  ... lines_server.py identity NAME [--type agent] --key-file F [--bearer]   create or rotate, key to F (600)
  ... lines_server.py seed-demo [import.json]                                  build data/demo.db from data.ts
"""

import asyncio
import base64
import binascii
import html
import json
import logging
import os
import random
import re
import subprocess
import sys
import time
import uuid
from datetime import date, datetime
from html.parser import HTMLParser
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from store import DOCS, Conflict, Store, diff, same_id  # noqa: E402

ROOT = HERE.parent
DEMO = os.environ.get("LINES_MODE") == "demo"
DATA = Path(os.environ.get("LINES_DATA", ROOT / "data"))
CONF = Path(os.environ.get("LINES_CONF", "~/.config/lines")).expanduser()
DB = DATA / ("demo.db" if DEMO else "path.db")
API_PORT, MCP_PORT, APP_PORT = (8781, 8782, 5180) if DEMO else (8771, 8772, 5173)
USER_KEY = CONF / ("demo-user.key" if DEMO else "user.key")
DEMO_TODAY = "2026-12-13"  # the demo's frozen "today" (src/data.ts)
HORIZON = "9999-12-31"  # "sooner or later": an event in mind with no date
CHANNEL = "lines"
FACES = json.loads((ROOT / "src" / "faces.json").read_text())  # the icons an identity can pick (the app draws them)
PIC_MAX = 100_000  # characters of a data: image; it is shown at 28 px
HEADS_UP_MAX = 140
log = logging.getLogger("path")

os.umask(0o077)
DATA.mkdir(mode=0o700, exist_ok=True)
CONF.mkdir(mode=0o700, parents=True, exist_ok=True)
store = Store(DB)


def write_secret(path: Path, text: str):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(path, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(text + "\n")
    os.chmod(path, 0o600)


def today():
    return DEMO_TODAY if DEMO else date.today().isoformat()


def ensure_owner():
    """The owner's identity (type user) and its key in USER_KEY, which Vite's proxy reads."""
    users = [i for i in store.identities() if i["type"] == "user"]
    if not users:
        _, key = store.create_identity("Me", "user")
        write_secret(USER_KEY, key)
    elif not USER_KEY.exists() or not store.auth(USER_KEY.read_text().strip()):
        write_secret(USER_KEY, store.new_key(users[0]["id"]))


# ---------------------------------------------------------------- the timeline, read the way the app reads it

def lines_of(state):
    """The paths tree: the trunk, the paths added, less those removed, with their edits (as model.js)."""
    cfg = state["paths"]
    edit, removed = cfg.get("edit", {}), set(cfg.get("removed", []))
    out, by = [], {}
    for b in [{"id": "vita", "name": "Vita", "emoji": "🌱", "color": "#F1EEE6"}, *cfg.get("added", [])]:
        if b["id"] in removed or (b.get("parent") and b["parent"] not in by):
            continue
        l = {**b, **edit.get(b["id"], {})}
        l["depth"] = by[l["parent"]]["depth"] + 1 if l.get("parent") else 0
        by[l["id"]] = l
        out.append(l)
    for l in out:
        l.setdefault("emoji", by.get(l.get("parent"), {}).get("emoji"))
    return out, by


def subtree(by, id):
    return {id} | {x for l in by.values() if l.get("parent") == id for x in subtree(by, l["id"])}


def events_of(state):
    return [{"id": k, **e} for k, e in state["events"].items() if isinstance(e, dict) and e.get("title")]


def kind(w):
    return {3: "milestone", 2: "event", 1: "routine"}.get(w, "event")


def text_of(h):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h or ""))).strip()


# ---------------------------------------------------------------- what changed, in words (history, events)

def by_id(a, b, label, inner=None):
    A = {str(x.get("id")): x for x in a if isinstance(x, dict)} if isinstance(a, list) else {}
    B = {str(x.get("id")): x for x in b if isinstance(x, dict)} if isinstance(b, list) else {}
    out = [f"added {label(B[k])}" for k in B if k not in A] + [f"removed {label(A[k])}" for k in A if k not in B]
    for k in B:
        if k in A and A[k] != B[k]:
            out += inner(A[k], B[k]) if inner else [f"changed {label(B[k])}"]
    return out


def note_change(a, b):
    hu = b.get("hu")
    if hu != a.get("hu"):
        rest = {k: v for k, v in b.items() if k not in ("hu", "at", "by")} != {k: v for k, v in a.items() if k not in ("hu", "at", "by")}
        said_ = (f"read the heads-up on {note_label(b)}" if hu and hu.get("seen") else
                 f"heads-up on {note_label(b)}: {hu['text']}" if hu else f"cleared the heads-up on {note_label(b)}")
        return [said_] + ([f"changed {note_label(b)}"] if rest else [])
    return [f"changed {note_label(b)}"]


def note_label(n):
    return "note '" + ((n.get("title") or text_of(n.get("html")))[:50] or "empty") + "'"


def expand(doc, c):
    """A change of a whole object (a seed, a first edit) as the leaf changes inside it; an event stays whole."""
    p, a, b = c["path"], c.get("from"), c.get("to")
    if not (isinstance(a, dict) or isinstance(b, dict)) or (doc == "events" and len(p) == 1) or doc == "identities":
        return [c]
    return [x for d in diff(a if isinstance(a, dict) else {}, b if isinstance(b, dict) else {})
            for x in expand(doc, {**d, "path": p + d["path"]})]


def describe(doc, changes, state):
    """Short sentences for one audit entry; never fails (an odd change is just "changed <doc>")."""
    try:
        return said(doc, [x for c in changes for x in expand(doc, c)], state)
    except Exception:
        log.exception("describe")
        return [f"changed {doc}"]


def said(doc, changes, state):
    out = []
    events = state["events"]
    for c in changes:
        p, a, b = c["path"], c.get("from"), c.get("to")
        if doc == "events":
            t = (b or a or {}).get("title") if len(p) == 1 else events.get(p[0], {}).get("title")
            if len(p) == 1:
                out.append(f"added event '{t}' ({b.get('date')})" if a is None else
                           f"deleted event '{t}'" if b is None else f"changed event '{t}'")
            else:
                out.append(f"event '{t}': {p[-1]} {json.dumps(a, ensure_ascii=False)} → {json.dumps(b, ensure_ascii=False)}")
        elif doc == "paths":
            if p == ["added"]:
                out += [x.replace("added", "added path").replace("removed", "dropped path")
                        for x in by_id(a or [], b or [], lambda l: f"'{l.get('name')}'")]
            elif p == ["removed"]:
                out.append(f"removed paths {sorted(set(b or []) - set(a or []))}")
            elif p[:1] == ["edit"]:
                out.append(f"path {p[1]}: {p[-1] if len(p) > 2 else 'edit'} → {json.dumps(b, ensure_ascii=False)}")
            else:
                out.append("changed paths")
        elif doc == "periods":
            out += [x + " (period)" for x in by_id(a or [], b or [], lambda x: f"'{x.get('name')}'")]
        elif doc == "notes":
            out += by_id(a or [], b or [], note_label, note_change)
        elif doc == "identities":
            name = (b or {}).get("name") if len(p) == 1 else NAMES().get(p[0], p[0])
            out.append(f"identity '{name}': " + ("created" if len(p) == 1 else "renamed" if p[-1] == "name"
                                                 else f"picture → {b}" if p[-1] == "pic" else "keys revoked" if b is None else "new key"))
        else:
            out.append(f"settings: {doc}{'.' + '.'.join(map(str, p)) if p else ''} changed")
    return out


def people():
    """Name and picture of every identity, for the app and for the history. "me" is the app's owner."""
    out = {i["id"]: {"name": i["name"], "pic": i["pic"]} for i in store.identities()}
    owner_ = next((i["id"] for i in store.identities() if i["type"] == "user"), None)
    return out | ({"me": out[owner_]} if owner_ else {})


def note_log(id, limit=30):
    """The history of one note, for the app and for agents: who, when, what; a heads-up with its text."""
    names, out = people(), []
    WORDS = {"html": "text", "color": "colour", "pin": "pinned", "arch": "archived"}
    for h in store.note_history(id, limit):
        f = dict(h["fields"])
        old, hu = f.pop("hu", (None, None))
        e = {"id": h["id"], "at": h["at"], "by_id": h["identity_id"],
             "by": names.get(h["identity_id"], {}).get("name", "system"), "did": h["did"],
             "changed": {WORDS.get(k, k): [text_of(x) if k == "html" else x for x in v] for k, v in f.items()}}
        if hu and not hu.get("seen"):
            e["heads_up"] = hu["text"]
        elif hu and old and h["did"] == "changed":
            e["read_heads_up"] = hu["text"]
        elif old and not hu and h["did"] == "changed":
            e["cleared_heads_up"] = old["text"]
        out.append(e)
    return out


def check_pic(pic):
    """An icon's name, or a small PNG, JPEG or WebP as a data: URI. Nothing else: the app shows it as it is."""
    if pic in FACES:
        return pic
    m = re.fullmatch(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)", pic or "")
    if not m:
        raise ValueError(f"a picture is one of the icons ({', '.join(FACES)}) or data:image/png|jpeg|webp;base64,…")
    if len(pic) > PIC_MAX:
        raise ValueError(f"the picture is too large ({len(pic)} characters, at most {PIC_MAX}): 128 x 128 px is enough")
    try:
        raw = base64.b64decode(m[2], validate=True)
    except binascii.Error:
        raise ValueError("the picture is not valid base64") from None
    if not {"png": raw.startswith(b"\x89PNG\r\n\x1a\n"), "jpeg": raw.startswith(b"\xff\xd8\xff"),
            "webp": raw[:4] == b"RIFF" and raw[8:12] == b"WEBP"}[m[1]]:
        raise ValueError(f"the picture is not a {m[1]} image")
    return pic


def NAMES():
    return {i["id"]: i["name"] for i in store.identities()}


def entry(row, state):
    return {"id": row["id"], "at": datetime.fromtimestamp(row["at"]).astimezone().isoformat(timespec="seconds"),
            "by": row.get("name") or "system", "by_type": row.get("type"), "via": row["via"], "doc": row["doc"],
            "summary": describe(row["doc"], row["changes"], state), "changes": row["changes"]}


# ---------------------------------------------------------------- note HTML from agents: an allowlist

class Clean(HTMLParser):
    TAGS = {"b", "i", "u", "strong", "em", "h3", "h4", "br", "div", "p", "ul", "ol", "li", "span"}
    AS = {"h1": "h3", "h2": "h4"}  # the app's own Heading and Subheading
    CLASSES = {"ref", "check", "done", "tag"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []

    def handle_starttag(self, tag, attrs):
        tag = self.AS.get(tag, tag)
        if tag not in self.TAGS:
            return
        keep = []
        for k, v in attrs:
            v = v or ""
            if k == "class" and set(v.split()) <= self.CLASSES:
                keep.append((k, v))
            elif k == "data-ref" and re.fullmatch(r"[epd]:[\w.-]{1,80}", v):
                keep.append((k, v))
            elif k == "contenteditable" and v == "false":
                keep.append((k, v))
            elif k == "style" and re.fullmatch(r"--l:\s*#[0-9a-fA-F]{3,8}", v.strip()):
                keep.append((k, v))
        self.out.append(f"<{tag}" + "".join(f' {k}="{html.escape(v)}"' for k, v in keep) + ">")

    def handle_endtag(self, tag):
        tag = self.AS.get(tag, tag)
        if tag in self.TAGS and tag != "br":
            self.out.append(f"</{tag}>")

    def handle_data(self, data):
        self.out.append(html.escape(data, quote=False))


def clean_html(h):
    c = Clean()
    c.feed(h or "")
    c.close()
    return "".join(c.out)


def note_html(text=None, html_=None):
    if html_ is not None:
        return clean_html(html_)
    return "<br>".join(html.escape(l, quote=False) for l in (text or "").split("\n"))


# ---------------------------------------------------------------- MCP: tools, resources, events

from dots_bridge import DotsBridge, Settings  # noqa: E402
from dots_bridge.config import write_config  # noqa: E402
from dots_bridge.errors import BridgeError  # noqa: E402
from dots_bridge.mcp import create_mcp  # noqa: E402
from fastmcp.exceptions import ToolError  # noqa: E402
from fastmcp.server.dependencies import get_http_request  # noqa: E402
from starlette.applications import Starlette  # noqa: E402
from starlette.requests import Request  # noqa: E402
from starlette.responses import JSONResponse  # noqa: E402
from starlette.routing import Route  # noqa: E402

BRIDGE_CONF = CONF / ("demo-bridge.toml" if DEMO else "bridge.toml")
if not BRIDGE_CONF.exists():
    write_config(BRIDGE_CONF, f"http://127.0.0.1:{MCP_PORT}")
settings = Settings.from_file(BRIDGE_CONF)
settings.db_path = DATA / ("demo-events.sqlite3" if DEMO else "lines-events.sqlite3")
settings.subscription_ttl_seconds = 604800
bridge = DotsBridge(settings)
mcp = create_mcp(bridge, None)
mcp._mcp_server.name = "Lines"  # create_mcp hardcodes its own name; FastMCP has no setter
mcp.instructions = (HERE / "GUIDE.md").read_text()


async def _no_oauth_schemes(ctx, call_next):
    """create_mcp tags tools with oauth2 securitySchemes; this server uses keys (as tg_mcp.py)."""
    result = await call_next(ctx)
    if ctx.method == "tools/list" and isinstance(result, dict):
        tools = []
        for t in result.get("tools", []):
            t = {k: v for k, v in t.items() if k != "securitySchemes"}
            if "_meta" in t:
                t["_meta"] = {k: v for k, v in t["_meta"].items() if k != "securitySchemes"}
            tools.append(t)
        result = {**result, "tools": tools}
    return result


mcp._mcp_server.middleware.insert(0, _no_oauth_schemes)
READ = {"annotations": {"readOnlyHint": True, "openWorldHint": False}}
WRITE = {"annotations": {"readOnlyHint": False, "destructiveHint": False, "openWorldHint": False}}
DROP = {"annotations": {"readOnlyHint": False, "destructiveHint": True, "openWorldHint": False}}


def who():
    a = get_http_request().headers.get("authorization", "")
    w = store.auth(a[7:].strip()) if a[:7].lower() == "bearer " else None
    if not w:
        raise ToolError("unauthorized: this key is unknown or revoked")
    return w


def writer():
    w = who()
    if "write" not in w["scopes"]:
        raise ToolError(f"{w['name']}'s key can read only")
    return w


def change(doc, f, w):
    try:
        value, aid = store.mutate(doc, f, w, "mcp", request_id="req_" + uuid.uuid4().hex[:12])
    except Conflict:
        raise ToolError("conflict: changed meanwhile, read again and retry") from None
    return value, aid


def ok(aid, **more):
    return {"ok": True, "audit_id": aid, "unchanged": aid is None, **more}


def check_date(d, name="date"):
    if d is None:
        return None
    try:
        date.fromisoformat(d)
    except (TypeError, ValueError):
        raise ToolError(f"{name} must be YYYY-MM-DD") from None
    return d


def new_id(prefix):
    return prefix + uuid.uuid4().hex[:10]


def need_paths(paths, by):
    bad = [p for p in paths if p not in by or p == "vita"]
    if not paths or bad:
        raise ToolError(f"unknown or trunk paths {bad}; use get_timeline for path ids (the trunk 'vita' holds no events)")


@mcp.tool(**READ)
async def whoami() -> dict:
    """Your identity on Lines (name, type user|agent, scopes, picture), the icons you can pick with
    update_identity, and today's date."""
    w = who()
    pic = store.identity(w["identity_id"])["pic"]
    return {k: w[k] for k in ("name", "type", "scopes")} | {
        "picture": "custom image" if pic and pic.startswith("data:") else pic, "icons": list(FACES),
        "today": today(), "demo": DEMO}


@mcp.tool(**WRITE)
async def update_identity(name: str | None = None, icon: str | None = None, picture: str | None = None) -> dict:
    """Choose how the owner sees you: your name and your face, on every heads-up and edit you make. Only yours changes.

    icon: one of the names in whoami's icons. picture instead: your own image, a data: URI (PNG, JPEG or
    WebP, 128 x 128 px, at most 100,000 characters). The owner can change both in Settings."""
    w = writer()
    iid = w["identity_id"]
    if name is None and icon is None and picture is None:
        raise ToolError("give a name, an icon or a picture")
    if icon is not None and picture is not None:
        raise ToolError("give an icon or a picture, not both")
    if icon is not None and icon not in FACES:
        raise ToolError(f"unknown icon; pick one of {', '.join(FACES)}")
    aid = None
    if name is not None:
        name = " ".join(name.split())
        taken = {i["name"].casefold() for i in store.identities() if i["id"] != iid} | {"you", "me", "system"}
        if not 0 < len(name) <= 40 or name.casefold() in taken:
            raise ToolError("a name has 1 to 40 characters and is not used by another identity")
    try:
        pic = check_pic(icon or picture) if icon or picture else None
    except ValueError as exc:
        raise ToolError(str(exc)) from None
    if name is not None and name != w["name"]:
        store.rename_identity(iid, name, w, "mcp")
        aid = store.version()
    if pic:
        aid = store.set_pic(iid, pic, w, "mcp") or aid
    return ok(aid)


@mcp.tool(**READ)
async def get_timeline(path: str = "", start: str = "", end: str = "", query: str = "", in_mind: bool = True,
                       limit: int = 500) -> dict:
    """The owner's paths (tree) and events, oldest first; periods too.

    path: a path id: only its events and those of its sub-paths. start/end: YYYY-MM-DD bounds.
    query: text in the title. in_mind=False leaves out the marks in mind (plans, goals not done yet).
    """
    who()
    state = store.state()
    lines, by = lines_of(state)
    if path and path not in by:
        raise ToolError(f"no path {path}")
    keep = subtree(by, path) if path else None
    evs = [e for e in events_of(state)
           if (not keep or set(e.get("lines", [])) & keep) and (not start or e["date"] >= start)
           and (not end or e["date"] <= end) and (in_mind or not e.get("mind"))
           and (not query or query.lower() in e["title"].lower())]
    evs.sort(key=lambda e: (e["date"], e.get("time") or ""))
    prefs = state["prefs"]
    first, subs = {}, {x: subtree(by, x) for x in by}
    for e in events_of(state):
        for x, sub in subs.items():  # a path starts at the first event of its subtree
            if sub & set(e.get("lines", [])):
                first[x] = min(first.get(x, HORIZON), e["date"])
    return {
        "today": today(),
        "paths": [{"id": l["id"], "name": l["name"], "parent": l.get("parent"), "emoji": l.get("emoji"),
                   "color": l.get("color"), "start": first.get(l["id"]), "end": l.get("to"),
                   "ended": bool(l.get("to") and l["to"] < today()),
                   "events": sum(1 for e in evs if l["id"] in e.get("lines", []))}
                  for l in lines if not keep or l["id"] in keep],
        "events": [{"id": e["id"], "date": None if e["date"] == HORIZON else e["date"], "end": e.get("end"),
                    "time": e.get("time"), "title": e["title"], "paths": e.get("lines", []),
                    "kind": kind(e.get("w", 2)), "in_mind": bool(e.get("mind")), "period": e.get("period"),
                    "repeat": e.get("repeat"), "level": prefs.get("over", {}).get(e["id"], "auto"),
                    "category": prefs.get("cat", {}).get(e["id"])} for e in evs[:max(1, min(limit, 5000))]],
        "periods": [p for p in state["periods"] if not keep or p.get("line") in keep],
        "truncated": len(evs) > limit,
    }


@mcp.tool(**WRITE)
async def add_path(name: str, parent: str = "vita", emoji: str = "", color: str = "", end: str = "") -> dict:
    """Add a path (a line of the owner's life) under parent ('vita' = a main path). Sub-paths take their
    parent's colour; a main path should get a colour (#RRGGBB) and an emoji. A path with the same name
    under the same parent is returned, not duplicated. end: YYYY-MM-DD when it ended (empty = ongoing)."""
    w = writer()
    _, by = lines_of(store.state())
    if parent not in by:
        raise ToolError(f"no parent path {parent}")
    same = [l for l in by.values() if l.get("parent") == parent and l["name"].strip().lower() == name.strip().lower()]
    if same:
        return ok(None, id=same[0]["id"], existed=True)
    pid = new_id("p")
    p = {"id": pid, "parent": parent, "name": name.strip()}
    if emoji or parent == "vita":
        p["emoji"] = emoji or "✨"
    if color or parent == "vita":
        if color and not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
            raise ToolError("color must be #RRGGBB")
        p["color"] = color or "#9AA0A6"
    if end:
        p["to"] = check_date(end, "end")
    _, aid = change("paths", lambda c: c | {"added": [*c.get("added", []), p]}, w)
    return ok(aid, id=pid)


@mcp.tool(**WRITE)
async def update_path(id: str, name: str | None = None, emoji: str | None = None, color: str | None = None,
                      end: str | None = None) -> dict:
    """Rename a path or change its emoji, colour (#RRGGBB) or end date (YYYY-MM-DD; "" = ongoing again)."""
    w = writer()
    _, by = lines_of(store.state())
    if id not in by:
        raise ToolError(f"no path {id}")
    v = {k: x for k, x in (("name", name), ("emoji", emoji), ("color", color)) if x is not None}
    if color and not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
        raise ToolError("color must be #RRGGBB")
    if end is not None:
        v["to"] = check_date(end, "end") if end else None
    _, aid = change("paths", lambda c: c | {"edit": {**c.get("edit", {}), id: {**c.get("edit", {}).get(id, {}), **v}}}, w)
    return ok(aid)


@mcp.tool(**DROP)
async def remove_path(id: str) -> dict:
    """Remove a path and, with it, its sub-paths from view. Its events keep their other paths; an event on
    this path only drops out of every view: move it first (update_event) unless that is what the owner wants."""
    w = writer()
    state = store.state()
    _, by = lines_of(state)
    if id not in by or id == "vita":
        raise ToolError(f"no removable path {id}")
    gone = subtree(by, id)
    orphans = [e["title"] for e in events_of(state) if set(e.get("lines", [])) and set(e["lines"]) <= gone]

    def f(c):
        mine = any(a["id"] == id for a in c.get("added", []))
        return c | {"added": [a for a in c.get("added", []) if a["id"] != id],
                    "removed": c.get("removed", []) if mine else [*c.get("removed", []), id]}
    _, aid = change("paths", f, w)
    return ok(aid, events_left_without_a_path=orphans[:50])


KINDS = {"milestone": 3, "event": 2, "routine": 1}


def event_fields(title, date_, paths, kind_, in_mind, end, time_, by, period=None, periods=(), repeat=None):
    v = {}
    if repeat is not None:
        if any(type(d) is not int or not 1 <= d <= 7 for d in repeat):
            raise ToolError("repeat is weekdays, 1 Mon ... 7 Sun")
        v["repeat"] = sorted(set(repeat)) or None
    if period is not None:
        if period and not any(str(p.get("id")) == period for p in periods):
            raise ToolError(f"no period {period}")
        v["period"] = next((p["id"] for p in periods if str(p.get("id")) == period), None) if period else None
    if title is not None:
        if not title.strip():
            raise ToolError("title is empty")
        v["title"] = title.strip()
    if paths is not None:
        need_paths(paths, by)
        v["lines"] = list(dict.fromkeys(paths))
    if kind_ is not None:
        if kind_ not in KINDS:
            raise ToolError("kind is milestone, event or routine")
        v["w"] = KINDS[kind_]
    if in_mind is not None:
        v["mind"] = in_mind
    if date_ is not None:
        v["date"] = check_date(date_) if date_ else HORIZON
    if end is not None:
        v["end"] = check_date(end, "end") if end else None
    if time_ is not None:
        if time_ and not re.fullmatch(r"\d\d:\d\d", time_):
            raise ToolError("time is HH:MM")
        v["time"] = time_ or None
    return v


@mcp.tool(**WRITE)
async def add_event(title: str, date: str, paths: list[str], kind: str = "event", in_mind: bool = False,
                    end: str = "", time: str = "", period: str = "", repeat: list[int] | None = None) -> dict:
    """Add an event (a stop) on one or more paths. One event on several paths is ONE event with several
    paths (an interchange), never a copy per path. kind: milestone | event | routine.
    date: YYYY-MM-DD; "" only with in_mind=True (a plan or goal "sooner or later").
    in_mind=True: not happened yet / not done (a plan, a goal). end/time optional (YYYY-MM-DD, HH:MM).
    period: the id of the period it belongs to (a project or client of that path), shown above its title.
    repeat: the weekdays it recurs on (1 Mon ... 7 Sun), e.g. [1,2,3,4,5]; each time it happens is its own event.
    An event with the same title and date is returned, not duplicated."""
    w = writer()
    state = store.state()
    _, by = lines_of(state)
    if not date and not in_mind:
        raise ToolError("date is required (empty only for a mark in mind)")
    v = event_fields(title, date, paths, kind, in_mind, end or None, time or None, by, period or None, state["periods"], repeat or None)
    same = [e for e in events_of(state) if e["title"].lower() == v["title"].lower() and e["date"] == v["date"]]
    if same:
        return ok(None, id=same[0]["id"], existed=True)
    eid = new_id("e")
    _, aid = change("events", lambda c: c | {eid: {k: x for k, x in v.items() if x is not None}}, w)
    return ok(aid, id=eid)


@mcp.tool(**WRITE)
async def update_event(id: str, title: str | None = None, date: str | None = None, paths: list[str] | None = None,
                       kind: str | None = None, in_mind: bool | None = None, end: str | None = None,
                       time: str | None = None, level: str | None = None, category: str | None = None,
                       period: str | None = None, repeat: list[int] | None = None) -> dict:
    """Change an event. Only the fields given change. date "" = sooner or later (in mind only);
    end/time/period "" and repeat [] clear them. period: the id of the period it belongs to.
    repeat: the weekdays it recurs on (1 Mon ... 7 Sun). level: auto | big | main | all | trivial, the detail level it shows from
    (auto = its kind's or category's level). category: a custom category id (get_settings) or "" for none."""
    w = writer()
    state = store.state()
    _, by = lines_of(state)
    if id not in state["events"]:
        raise ToolError(f"no event {id}")
    v = event_fields(title, date, paths, kind, in_mind, end, time, by, period, state["periods"], repeat)
    aid = None
    if v:
        def f(c):
            e = {**c[id], **v}
            return c | {id: {k: x for k, x in e.items() if x is not None}}
        _, aid = change("events", f, w)
    if level is not None or category is not None:
        cats = {c["id"] for c in state["prefs"].get("cats", [])}
        lv = {"auto": None, "big": 1, "main": 2, "all": 3, "trivial": 4}
        if level is not None and level not in lv:
            raise ToolError("level is auto, big, main, all or trivial")
        if category and category not in cats:
            raise ToolError(f"no category {category}; custom ones: {sorted(cats)}")

        def g(p):
            if level is not None:
                over = {k: x for k, x in p.get("over", {}).items() if k != id}
                p["over"] = over | ({id: lv[level]} if lv[level] else {})
            if category is not None:
                cat = {k: x for k, x in p.get("cat", {}).items() if k != id}
                p["cat"] = cat | ({id: category} if category else {})
            return p
        _, aid2 = change("prefs", lambda p: g(prefs_of(p)), w)
        aid = aid2 or aid
    return ok(aid)


@mcp.tool(**DROP)
async def delete_event(id: str) -> dict:
    """Delete an event for good (history keeps a copy). Ask the owner first."""
    w = writer()
    if id not in store.get("events"):
        raise ToolError(f"no event {id}")
    _, aid = change("events", lambda c: {k: x for k, x in c.items() if k != id}, w)
    return ok(aid)


@mcp.tool(**WRITE)
async def add_period(path: str, name: str, start: str, end: str = "") -> dict:
    """Add a period: a named stretch of time on one path (a box growing out of its line), e.g. a thesis on
    the study path. end "" = still going. Same path, name and start is returned, not duplicated."""
    w = writer()
    state = store.state()
    _, by = lines_of(state)
    if path not in by:
        raise ToolError(f"no path {path}")
    start, end = check_date(start, "start"), check_date(end, "end") if end else None
    if end and end < start:
        start, end = end, start
    same = [p for p in state["periods"] if p.get("line") == path and p.get("name") == name and p.get("from") == start]
    if same:
        return ok(None, id=same[0]["id"], existed=True)
    pid = new_id("u")
    _, aid = change("periods", lambda ps: [*ps, {"name": name, "line": path, "from": start, "to": end, "id": pid}], w)
    return ok(aid, id=pid)


@mcp.tool(**WRITE)
async def update_period(id: str, name: str | None = None, path: str | None = None, start: str | None = None,
                        end: str | None = None) -> dict:
    """Change a period's name, path, start or end (YYYY-MM-DD; end "" = still going)."""
    w = writer()
    state = store.state()
    if not any(p.get("id") == id for p in state["periods"]):
        raise ToolError(f"no period {id}")
    if path is not None and path not in lines_of(state)[1]:
        raise ToolError(f"no path {path}")
    v = {k: x for k, x in (("name", name), ("line", path), ("from", check_date(start, "start"))) if x is not None}
    if end is not None:
        v["to"] = check_date(end, "end") if end else None
    _, aid = change("periods", lambda ps: [{**p, **v} if p.get("id") == id else p for p in ps], w)
    return ok(aid)


@mcp.tool(**DROP)
async def remove_period(id: str) -> dict:
    """Remove a period (its events stay, no longer in it)."""
    w = writer()
    _, aid = change("periods", lambda ps: [p for p in ps if p.get("id") != id], w)
    change("events", lambda c: {k: {f: x for f, x in e.items() if f != "period" or str(x) != id} for k, e in c.items()}, w)
    return ok(aid)


def note_id():
    return time.time() * 1000 + random.random()  # the app's own id shape (Date.now() + Math.random())


def find(items, id, what):
    for x in items:
        if same_id(x.get("id"), id):
            return x
    raise ToolError(f"no {what} {id}")


@mcp.tool(**READ)
async def get_notes(query: str = "", tag: str = "", archived: bool = False) -> list[dict]:
    """The owner's notes, newest first: title, text, tags (#words), links (e:event, p:path, d:period), who
    edited it last, and its heads-up (read: the owner opened the note since). archived=True lists the archive
    instead. For everything that happened to one note, get_note_history."""
    who()
    out, names = [], people()
    name = lambda i: names.get(i, {}).get("name") if i else None
    for n in store.get("notes"):
        t = text_of(n.get("html"))
        if bool(n.get("arch")) != archived or (query and query.lower() not in (n.get("title", "") + " " + t).lower()):
            continue
        tags = sorted({m.lower() for m in re.findall(r"(?:^|\s)#([\w-]+)", t)})
        if tag and tag.lower().lstrip("#") not in tags:
            continue
        out.append({"id": n["id"], "title": n.get("title", ""), "text": t, "html": n.get("html", ""), "tags": tags,
                    "links": re.findall(r'data-ref="([^"]+)"', n.get("html", "")), "pinned": bool(n.get("pin")),
                    "color": n.get("color") or None, "edited_by": name(n.get("by")),
                    "heads_up": {"by": name(n["hu"]["by"]), "text": n["hu"]["text"], "read": bool(n["hu"].get("seen"))}
                    if n.get("hu") else None,
                    "updated": datetime.fromtimestamp(n.get("at", 0) / 1000).astimezone().isoformat(timespec="minutes")})
    return out


@mcp.tool(**READ)
async def get_note_history(id: float, limit: int = 30) -> list[dict]:
    """Everything that happened to one note, newest first: who (by) and when, which fields changed ([before,
    after]), each heads-up with its text (heads_up), when the owner read one (read_heads_up) and
    when one was taken away (cleared_heads_up)."""
    who()
    out = note_log(id, max(1, min(limit, 200)))
    if not out:
        raise ToolError(f"no history for note {id}")
    return [{k: v for k, v in e.items() if k not in ("id", "by_id")}
            | {"at": datetime.fromtimestamp(e["at"]).astimezone().isoformat(timespec="seconds")} for e in out]


def heads_up_of(text, w, at):
    text = " ".join(text.split())
    if len(text) > HEADS_UP_MAX:
        raise ToolError(f"a heads-up is one line of at most {HEADS_UP_MAX} characters (this one has {len(text)})")
    return {"by": w["identity_id"], "text": text, "at": at} if text else None


@mcp.tool(**WRITE)
async def add_note(text: str = "", title: str = "", html: str | None = None, color: str = "", pinned: bool = False,
                   heads_up: str = "") -> dict:
    """Add a note (an observation or something to remember). text: plain text, #tags work, new lines kept.
    html instead of text: rich text (b, i, u, h1, h2, ul/ol/li, ul class="check" for a checklist).
    A link to an event, path or period: <span class="ref" contenteditable="false" data-ref="e:ID">name</span>
    (e:event id, p:path id, d:period id).
    heads_up: one line that runs across the top of the note until the owner opens it (see update_note)."""
    w = writer()
    if not (text.strip() or title.strip() or (html and text_of(html))):
        raise ToolError("an empty note is not kept")
    n = {"id": note_id(), "title": title, "html": note_html(text, html), "at": time.time() * 1000, "by": w["identity_id"]}
    if hu := heads_up_of(heads_up, w, n["at"]):
        n["hu"] = hu
    if color:
        n["color"] = color
    if pinned:
        n["pin"] = True
    _, aid = change("notes", lambda ns: [n, *ns], w)
    return ok(aid, id=n["id"])


@mcp.tool(**WRITE)
async def update_note(id: float, text: str | None = None, title: str | None = None, html: str | None = None,
                      color: str | None = None, pinned: bool | None = None, archived: bool | None = None,
                      heads_up: str | None = None) -> dict:
    """Change a note: its text (or html), title, colour, pinned, archived. Only what is given changes.

    heads_up: one line of plain text (at most 140 characters) that runs like a ticker across the top of the
    note, beside your face, until the owner opens it. It must make them want to open this note again: say
    what is new for them or what they must decide ("The second venue needs an answer by Friday"), not what you
    did ("Updated the note"). In the owner's language. A note has one: yours replaces the one before, which stays
    in get_note_history. It can go alone, with no other change. "" takes it away."""
    w = writer()
    find(store.get("notes"), id, "note")
    v = {k: x for k, x in (("title", title), ("color", color), ("pin", pinned), ("arch", archived)) if x is not None}
    if text is not None or html is not None:
        v["html"] = note_html(text, html)
    if archived:
        v["pin"] = False
    at = time.time() * 1000
    if v:
        v |= {"at": at, "by": w["identity_id"]}
    if heads_up is not None:
        v["hu"] = heads_up_of(heads_up, w, at)
    _, aid = change("notes", lambda ns: [{k: x for k, x in {**n, **v}.items() if k != "hu" or x}
                                         if same_id(n.get("id"), id) else n for n in ns], w)
    return ok(aid)


@mcp.tool(**DROP)
async def delete_note(id: float) -> dict:
    """Delete a note for good (history keeps a copy). To keep it out of sight, archive it instead."""
    w = writer()
    find(store.get("notes"), id, "note")
    _, aid = change("notes", lambda ns: [n for n in ns if not same_id(n.get("id"), id)], w)
    return ok(aid)


PREFS = {"kinds": {"3": 1, "2": 2, "1": 3}, "over": {}}  # the app's own defaults (App.tsx)


def prefs_of(p):
    return {**PREFS, **(p or {})}


SETTINGS = {
    "kinds": "the level each kind shows from: {\"3\": milestones, \"2\": events, \"1\": routine} → 1 big … 4 trivial",
    "cats": "custom event categories: [{id, name, emoji, lv 1..4}]",
    "time": "per level 0..3: {dividers: day|week|month|year|null, empty: calendar|compressed|text|null, elapsed: bool}",
    "open": "opening level by time slot: [{at: \"HH:MM\", days: [7 levels 0..3, Monday first]}]",
    "allPaths": "true: Settings lists ended paths too",
    "font": "title font id",
}


@mcp.tool(**READ)
async def get_settings() -> dict:
    """The app's settings (what each means, and their values)."""
    who()
    p = store.get("prefs")
    return {"meaning": SETTINGS, "values": {k: p.get(k) for k in SETTINGS if k != "font"} | {"font": store.get("font")}}


@mcp.tool(**WRITE)
async def update_settings(values: dict) -> dict:
    """Change settings: values is {name: new value} for names in get_settings (whole value per name)."""
    w = writer()
    bad = set(values) - set(SETTINGS)
    if bad:
        raise ToolError(f"unknown settings {sorted(bad)}")
    aid = None
    if "font" in values:
        _, aid = change("font", lambda _: values["font"], w)
    rest = {k: v for k, v in values.items() if k != "font"}
    if rest:
        _, aid2 = change("prefs", lambda p: prefs_of(p) | rest, w)
        aid = aid2 or aid
    return ok(aid)


@mcp.tool(**READ)
async def get_history(limit: int = 30, doc: str = "", identity: str = "", since_id: int = 0) -> list[dict]:
    """Who changed what, newest first: every change by the owner (app) or an agent (MCP), with its
    identity. doc: paths | events | periods | notes | prefs | font | identities.
    identity: a name or id. since_id: only entries after this audit id."""
    who()
    state = store.state()
    return [entry(r, state) for r in store.history(limit, doc or None, identity or None, since_id)]


RESOURCES = {"paths": "timeline", "events": "timeline", "periods": "timeline", "notes": "notes", "prefs": "settings", "font": "settings"}


@mcp.resource("path://guide", mime_type="text/markdown")
def guide_resource() -> str:
    """How Lines represents a life: lines, stops, interchanges, periods, levels, notes."""
    return mcp.instructions


@mcp.resource("path://timeline", mime_type="application/json")
def timeline_resource() -> str:
    """Paths, events and periods as stored (subscribe to know when they change)."""
    s = store.state()
    return json.dumps({k: s[k] for k in ("paths", "events", "periods")}, ensure_ascii=False)


@mcp.resource("path://notes", mime_type="application/json")
def notes_resource() -> str:
    """Notes as stored."""
    return json.dumps(store.get("notes"), ensure_ascii=False)


@mcp.resource("path://settings", mime_type="application/json")
def settings_resource() -> str:
    """Settings as stored."""
    return json.dumps({"prefs": store.get("prefs"), "font": store.get("font")}, ensure_ascii=False)


@mcp.resource("path://history", mime_type="application/json")
def history_resource() -> str:
    """The last 50 changes, with who made them."""
    s = store.state()
    return json.dumps([entry(r, s) for r in store.history(50)], ensure_ascii=False)


# ---- changes out: resource updates at once; to the dot, batched MCP Events

QUIET, LONGEST = 20, 120  # seconds: a burst of edits becomes one event
pending: list[dict] = []
first_at = last_at = 0.0
wake = asyncio.Event()


def on_change(doc, row):
    global first_at, last_at
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return  # a command line run: nobody listening
    for uri in {f"path://{RESOURCES.get(doc, 'history')}", "path://history"}:
        loop.create_task(mcp.notify_resource_updated(uri))
    if doc == "identities" or row["identity_id"] == store.meta("subscriber"):
        return  # never echo the dot's own changes back to it
    now = time.time()
    first_at = first_at if pending else now
    last_at = now
    pending.append(row)
    wake.set()


store.listeners.append(on_change)


async def flush_loop():
    global pending
    while True:
        await wake.wait()
        wake.clear()
        while pending and time.time() < min(last_at + QUIET, first_at + LONGEST):
            await asyncio.sleep(1)
        rows, pending = pending, []
        if not rows:
            continue
        state = store.state()
        names = {i["id"]: i["name"] for i in store.identities()}
        lines = [f"{names.get(r['identity_id'], 'system')} ({'app' if r['via'] == 'app' else r['via']}): {s}"
                 for r in rows for s in describe(r["doc"], json.loads(r["changes"]), state)]
        text = "Lines changed:\n" + "\n".join(lines[:40]) + (f"\n… {len(lines) - 40} more" if len(lines) > 40 else "")
        meta = {"source": "path", "kind": "change", "docs": sorted({r["doc"] for r in rows}),
                "by": sorted({names.get(r["identity_id"], "system") for r in rows}),
                "audit_ids": [rows[0]["id"], rows[-1]["id"]]}
        try:
            await bridge.send_message(text[:60000], channel=CHANNEL, metadata=meta,
                                      idempotency_key=f"path-{rows[0]['id']}-{rows[-1]['id']}")
        except BridgeError as exc:  # no_subscription: the dot is not listening yet
            log.warning("path event not sent: %s", exc.code)
        except Exception:
            log.exception("lines event")


RENEW_WITHIN = 36 * 3600
RENEW_TEXT = ("Renew now your subscription to app.message.created with channel=\"lines\" on the plugin "
              "Lines (same parameters), then close this event with reply_to_app \"ok\".")


async def renew_loop():
    """Subscriptions last 7 days: before the end, ask the dot over the live one to renew it (as tg_mcp.py)."""
    while True:
        try:
            subs = [s for s in await bridge.list_subscriptions() if s["channel"] == CHANNEL]
            exp = max((datetime.fromisoformat(s["expires_at"]).timestamp() for s in subs), default=0)
            if time.time() < exp < time.time() + RENEW_WITHIN:
                await bridge.send_message(RENEW_TEXT, channel=CHANNEL, metadata={"system": "renew_subscription"},
                                          idempotency_key=f"path-renew-{int(exp)}")
        except Exception:
            log.exception("path renew")
        await asyncio.sleep(1800)


class Keyed:
    """Every MCP request needs a live key. Also notes which identity subscribes to the events."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        a = dict(scope["headers"]).get(b"authorization", b"").decode()
        w = store.auth(a[7:].strip()) if a[:7].lower() == "bearer " else None
        if not w:
            log.warning("mcp: refused %s %s (no live key)", scope.get("method"), scope.get("path"))
            return await JSONResponse({"error": "unauthorized"}, 401, {"www-authenticate": "Bearer"})(scope, receive, send)
        body, more = b"", True
        while more:
            m = await receive()
            body += m.get("body", b"")
            more = m.get("more_body", False)
            if len(body) > 1 << 20:
                return await JSONResponse({"error": "too large"}, 413)(scope, receive, send)
        try:
            msg = json.loads(body or b"{}")
            if isinstance(msg, dict) and msg.get("method") == "events/subscribe":
                store.meta("subscriber", w["identity_id"])
        except ValueError:
            pass
        sent = False

        async def replay():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": body, "more_body": False}
        await self.app(scope, replay, send)


local = ["127.0.0.1", "localhost", f"127.0.0.1:{MCP_PORT}", f"localhost:{MCP_PORT}"]
mcp_app = mcp.http_app(path="/mcp", json_response=True, stateless_http=True, allowed_hosts=local,
                       allowed_origins=[f"http://{h}" for h in local])


# ---------------------------------------------------------------- API for the app (owner only, never tunnelled)

LOCAL = r"(localhost|127\.0\.0\.1)(:\d+)?"  # any local port: a dev server for checks may run beside 5173


def owner(r: Request):
    """The owner, through Vite's proxy: header X-Path (forces a CORS preflight that never passes),
    a local Host, a local Origin on writes, and the owner's key (added by the proxy, never in the page)."""
    if r.headers.get("x-path") != "1" or not re.fullmatch(LOCAL, r.headers.get("host", "")):
        return None
    if r.method != "GET" and not re.fullmatch("http://" + LOCAL, r.headers.get("origin", "")):
        return None
    a = r.headers.get("authorization", "")
    w = store.auth(a[7:].strip()) if a[:7].lower() == "bearer " else None
    return w if w and w["type"] == "user" else None


def api(f):
    async def handler(r: Request):
        w = owner(r)
        if not w:
            return JSONResponse({"error": "forbidden"}, 403)
        try:
            return await f(r, w)
        except (KeyError, ValueError) as exc:
            return JSONResponse({"error": str(exc)}, 400)
    return handler


@api
async def get_state(r, w):
    return JSONResponse({"mode": "demo" if DEMO else "real", "today": today() if DEMO else None,
                         "me": {"id": w["identity_id"], "name": w["name"]}, "version": store.version(),
                         "people": people(), "docs": store.written()})


@api
async def get_version(r, w):
    return JSONResponse({"version": store.version()})


@api
async def patch(r, w):
    b = await r.json()
    doc, changes = b.get("doc"), b.get("changes")
    if doc not in DOCS or not isinstance(changes, list) or not all(
            isinstance(c, dict) and isinstance(c.get("path"), list) for c in changes):
        raise ValueError("doc and changes [{path, from, to}] are required")
    prev = store.version()
    try:
        _, aid = store.mutate(doc, None, w, "app", changes=changes)
    except Conflict:
        return JSONResponse({"error": "conflict", "doc": doc}, 409)
    return JSONResponse({"version": store.version(), "prev": prev, "audit_id": aid})


@api
async def import_local(r, w):
    """The browser's old localStorage, once: kept as a file (for the demo seed); in the real store only the
    settings are taken, and only if the store has none (the real store starts with no paths and no events)."""
    b = await r.json()
    docs = b.get("docs")
    if not isinstance(docs, dict):
        raise ValueError("docs required")
    out = DATA / "imports" / f"localstorage-{APP_PORT}-{int(time.time())}.json"
    write_secret(out, json.dumps(docs, ensure_ascii=False))
    taken = []
    if not DEMO:
        if isinstance(docs.get("prefs"), dict) and not store.get("prefs"):
            prefs = docs["prefs"] | {"over": {}, "cat": {}}  # those named demo events
            store.mutate("prefs", lambda _: prefs, w, "import")
            taken.append("prefs")
        if isinstance(docs.get("font"), str) and store.get("font") is None:
            store.mutate("font", lambda _: docs["font"], w, "import")
            taken.append("font")
    return JSONResponse({"saved": out.name, "taken": taken})


@api
async def history(r, w):
    q = r.query_params
    state = store.state()
    rows = store.history(int(q.get("limit", 50)), q.get("doc"), q.get("identity"), int(q.get("since", 0)),
                         int(q["before"]) if q.get("before") else None)
    return JSONResponse([entry(x, state) | {"changes": None} for x in rows])


@api
async def note_history(r, w):
    return JSONResponse([e | {"by_id": "me"} if e["by_id"] == w["identity_id"] else e
                         for e in note_log(r.path_params["id"], 100)])


@api
async def identities(r, w):
    if r.method == "POST":
        b = await r.json()
        iid, key = store.create_identity(b.get("name", ""), b.get("type", "agent"), w, "app",
                                         b.get("scopes") or ("read", "write"))
        return JSONResponse({"id": iid, "key": key})
    return JSONResponse({"me": w["identity_id"], "identities": store.identities()})


@api
async def identity(r, w):
    iid, act = r.path_params["id"], r.path_params.get("act")
    if act in ("key", "revoke") and iid == w["identity_id"]:
        raise ValueError("the app's own key is managed by the server (user.key), not from the app")
    if act == "key":
        return JSONResponse({"key": store.new_key(iid, w, "app")})
    if act == "revoke":
        store.revoke(iid, w, "app")
    elif act == "pic":
        store.set_pic(iid, check_pic((await r.json()).get("pic")), w, "app")
    elif act == "rename":
        store.rename_identity(iid, (await r.json()).get("name", ""), w, "app")
    else:
        raise ValueError("unknown action")
    return JSONResponse({"ok": True})


api_app = Starlette(routes=[
    Route("/api/state", get_state), Route("/api/version", get_version),
    Route("/api/patch", patch, methods=["POST"]), Route("/api/import", import_local, methods=["POST"]),
    Route("/api/history", history), Route("/api/notes/{id}/history", note_history), Route("/api/identities", identities, methods=["GET", "POST"]),
    Route("/api/identities/{id}/{act}", identity, methods=["POST"]),
])


# ---------------------------------------------------------------- commands

async def serve():
    import uvicorn
    ensure_owner()
    await bridge.start()
    tasks = [asyncio.create_task(flush_loop()), asyncio.create_task(renew_loop())]
    servers = [uvicorn.Server(uvicorn.Config(api_app, host="127.0.0.1", port=API_PORT, log_level="warning")),
               uvicorn.Server(uvicorn.Config(Keyed(mcp_app), host="127.0.0.1", port=MCP_PORT, log_level="warning",
                                             lifespan="on"))]
    print(f"Lines ({'demo' if DEMO else 'real'}): api 127.0.0.1:{API_PORT}, mcp http://127.0.0.1:{MCP_PORT}/mcp, "
          f"db {DB}", flush=True)
    try:
        await asyncio.gather(*(s.serve() for s in servers))
    finally:
        for t in tasks:
            t.cancel()
        await bridge.close()


def add_identity(argv):
    """identity NAME [--type agent|user] --key-file F [--bearer]: create NAME, or give it a new key (old ones
    revoked). The key goes only to F (mode 600); with --bearer F holds "Bearer <key>" (a header value)."""
    name = argv[0]
    kind_ = argv[argv.index("--type") + 1] if "--type" in argv else "agent"
    out = Path(argv[argv.index("--key-file") + 1]).expanduser()
    same = [i for i in store.identities() if i["name"] == name]
    key = store.new_key(same[0]["id"]) if same else store.create_identity(name, kind_)[1]
    write_secret(out, ("Bearer " if "--bearer" in argv else "") + key)
    print(f"{'new key for' if same else 'created'} {name}; key in {out}")


def seed_demo(argv):
    """data/demo.db from src/data.ts (the only reader of data.ts) plus, if given, a localStorage import
    (data/imports/*.json) so the demo looks as it did in the browser."""
    if not DEMO:
        sys.exit("run with LINES_MODE=demo")
    if any(store.get(k) for k in ("paths", "events")):
        sys.exit(f"{DB} already has data: delete it to seed again")
    js = "import * as d from %s; console.log(JSON.stringify({LINES: d.LINES, EVENTS: d.EVENTS, periods: d.PERIODS, notes: d.NOTES, people: d.PEOPLE}))" % json.dumps(
        (ROOT / "src" / "data.ts").as_uri())
    d = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js], text=True))
    old = json.loads(Path(argv[0]).read_text()) if argv else {}
    paths = old.get("paths") or {}
    added = [l for l in d["LINES"] if l["id"] != "vita"] + paths.get("added", [])
    events = {str(e["id"]): {k: v for k, v in e.items() if k != "id"} for e in d["EVENTS"]}
    for k, v in (old.get("events") or {}).items():
        if k in events:
            events[k] = {**events[k], **v}
    docs = {"paths": {"added": added, "edit": paths.get("edit", {}), "removed": paths.get("removed", [])},
            "events": {k: {f: x for f, x in v.items() if x is not None} for k, v in events.items()}}
    for k in ("periods", "prefs", "notes", "font"):
        if old.get(k) is not None:
            docs[k] = old[k]
        elif d.get(k) is not None:  # the demo's own periods and notes (src/data.ts)
            docs[k] = d[k]
    for k, v in docs.items():
        store.mutate(k, lambda _, v=v: v, None, "seed")
    ensure_owner()
    store.set_pic(store.identities()[0]["id"], d["people"].pop("me")["pic"])
    for id, p in d["people"].items():  # the agents of its notes; `identity NAME` gives one a key
        store.db.execute("insert into identities values(?, ?, 'agent', ?, ?)", (id, p["name"], time.time(), p["pic"]))
    print(f"demo seeded: {len(added)} paths, {len(events)} events{', with ' + argv[0] if argv else ''}")


if __name__ == "__main__":
    logging.basicConfig(level=logging.WARNING, format="%(asctime)s %(name)s %(message)s")
    cmd = sys.argv[1] if len(sys.argv) > 1 else "serve"
    if cmd == "serve":
        asyncio.run(serve())
    elif cmd == "identity":
        add_identity(sys.argv[2:])
    elif cmd == "seed-demo":
        seed_demo(sys.argv[2:])
    else:
        sys.exit(__doc__)
