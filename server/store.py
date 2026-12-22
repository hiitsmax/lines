"""Lines store: the timeline in SQLite, with identities, their keys, and an audit of every change.

Stdlib only. Each document (paths, events, periods, prefs, todos, notes, font) is one JSON value, the same
shape the app keeps in memory. A change is a list of leaves: {path, from, to}. Recursion goes into objects
only; an array is one leaf. A missing "from" means the leaf was absent; a missing "to" deletes it.
"""

import copy
import hashlib
import hmac
import json
import secrets
import sqlite3
import time
import uuid

DOCS = {"paths": {}, "events": {}, "periods": [], "prefs": {}, "todos": [], "notes": [], "font": None}
SCOPES = ("read", "write")
_NONE = object()  # an absent leaf

SCHEMA = """
create table if not exists identities(
  id text primary key, name text not null, type text not null check(type in ('user', 'agent')),
  created_at real not null);
create table if not exists credentials(
  id text primary key, identity_id text not null references identities(id), key_hash text not null unique,
  hint text not null, scopes text not null, created_at real not null, last_used_at real, revoked_at real);
create table if not exists docs(
  key text primary key, value text not null, version integer not null, updated_at real not null,
  updated_by text);
create table if not exists audit(
  id integer primary key autoincrement, at real not null, identity_id text, credential_id text, request_id text,
  via text not null, doc text not null, changes text not null);
create table if not exists meta(k text primary key, v text);
"""


class Conflict(Exception):
    """The leaf changed since the writer read it."""


def same_id(a, b):
    """Ids as text; a note's id is a number, and 3 and 3.0 are the same note."""
    return str(a).removesuffix(".0") == str(b).removesuffix(".0")


def digest(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def diff(a, b, path=()):
    if isinstance(a, dict) and isinstance(b, dict):
        return [c for k in sorted(a.keys() | b.keys(), key=str)
                for c in diff(a.get(k, _NONE), b.get(k, _NONE), (*path, k))]
    if a is not _NONE and b is not _NONE and a == b and type(a) is type(b):
        return []
    c = {"path": list(path)}
    if a is not _NONE:
        c["from"] = a
    if b is not _NONE:
        c["to"] = b
    return [c]


def leaf(value, path):
    for k in path:
        if not isinstance(value, dict) or k not in value:
            return _NONE
        value = value[k]
    return value


def apply(value, changes):
    """Apply leaf changes to a copy; a change whose "from" is not the current leaf is a Conflict."""
    value = copy.deepcopy(value) if value is not _NONE else value
    for c in changes:
        path, now = c["path"], leaf(value, c["path"])
        was = c.get("from", _NONE)
        if not (now is _NONE and was is _NONE) and (now is _NONE or was is _NONE or now != was):
            raise Conflict(path)
        if not path:
            value = c.get("to")
            continue
        parent = value
        for k in path[:-1]:
            parent = parent.setdefault(k, {})
            if not isinstance(parent, dict):
                raise Conflict(path)
        if "to" in c:
            parent[path[-1]] = c["to"]
        else:
            parent.pop(path[-1], None)
    return value


def merge_notes(now, was, to):
    """The app sends all the notes at once. When another writer changed some meanwhile, keep both: note by note, field
    by field. Only the same field of the same note, changed on both sides, is a Conflict."""
    N, W, T = ({str(n["id"]).removesuffix(".0"): n for n in ns} for ns in (now, was, to))
    out = [n for k, n in N.items() if k not in W and k not in T]  # added by the other writer: at the top, as ever
    for k, mine in T.items():
        old, cur = W.get(k), N.get(k)
        if old is None or old == cur:
            out.append(mine)
        elif cur is None:
            if mine != old:
                raise Conflict([k])  # deleted there, changed here
        else:
            merged = dict(cur)
            for f in old.keys() | mine.keys():
                a, b, c = (x.get(f, _NONE) for x in (old, mine, cur))
                if b == a or b == c or (f == "hu" and c != a):  # a new heads-up stays unread
                    continue
                if c != a and f not in ("at", "by"):
                    raise Conflict([k, f])
                merged.pop(f, None)
                if b is not _NONE:
                    merged[f] = b
            out.append(merged)
    if any(k not in T and N.get(k, W[k]) != W[k] for k in W):
        raise Conflict([])  # deleted here, changed there
    return out


class Store:
    def __init__(self, path):
        self.db = sqlite3.connect(path, isolation_level=None, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.execute("pragma journal_mode=wal")
        self.db.execute("pragma foreign_keys=on")
        self.db.executescript(SCHEMA)
        if "pic" not in {c["name"] for c in self.db.execute("pragma table_info(identities)")}:
            self.db.execute("alter table identities add column pic text")  # an icon's name or a data: image
        self.listeners = []  # f(doc, audit_row) after each committed change

    def _tx(self):
        self.db.execute("begin immediate")

    def meta(self, k, v=_NONE):
        if v is _NONE:
            row = self.db.execute("select v from meta where k=?", (k,)).fetchone()
            return json.loads(row["v"]) if row else None
        self.db.execute("insert or replace into meta values(?, ?)", (k, json.dumps(v)))

    # ---- identities and keys ----

    def identities(self):
        out = []
        for i in self.db.execute("select * from identities order by created_at"):
            keys = [dict(c) | {"scopes": c["scopes"].split()} for c in self.db.execute(
                "select id, hint, scopes, created_at, last_used_at, revoked_at from credentials "
                "where identity_id=? order by created_at", (i["id"],))]
            out.append(dict(i) | {"keys": keys})
        return out

    def identity(self, id):
        row = self.db.execute("select * from identities where id=?", (id,)).fetchone()
        if not row:
            raise KeyError(f"no identity {id}")
        return dict(row)

    def _audit(self, actor, via, doc, changes, request_id=None):
        cur = self.db.execute(
            "insert into audit(at, identity_id, credential_id, request_id, via, doc, changes) "
            "values(?, ?, ?, ?, ?, ?, ?)",
            (time.time(), actor and actor["identity_id"], actor and actor["credential_id"], request_id, via, doc,
             json.dumps(changes, ensure_ascii=False)))
        return cur.lastrowid

    def _key(self, identity_id, scopes):
        key = "path_" + secrets.token_urlsafe(32)
        cid = "cred_" + uuid.uuid4().hex[:12]
        self.db.execute("insert into credentials values(?, ?, ?, ?, ?, ?, null, null)",
                        (cid, identity_id, digest(key), key[-4:], " ".join(scopes), time.time()))
        return cid, key

    def create_identity(self, name, type, actor=None, via="admin", scopes=SCOPES):
        """Returns (identity id, key). The key is shown once: only its hash is kept."""
        name = name.strip()
        if not name or type not in ("user", "agent") or set(scopes) - set(SCOPES):
            raise ValueError("name, type user|agent and scopes read/write are required")
        iid = "id_" + uuid.uuid4().hex[:12]
        self._tx()
        try:
            self.db.execute("insert into identities(id, name, type, created_at) values(?, ?, ?, ?)", (iid, name, type, time.time()))
            cid, key = self._key(iid, scopes)
            self._audit(actor, via, "identities", [{"path": [iid], "to": {"name": name, "type": type,
                                                                          "key": cid, "scopes": list(scopes)}}])
            self.db.execute("commit")
        except BaseException:
            self.db.execute("rollback")
            raise
        return iid, key

    def rename_identity(self, iid, name, actor=None, via="admin"):
        old = self.identity(iid)["name"]
        name = name.strip()
        if not name:
            raise ValueError("name is required")
        self._tx()
        self.db.execute("update identities set name=? where id=?", (name, iid))
        self._audit(actor, via, "identities", [{"path": [iid, "name"], "from": old, "to": name}])
        self.db.execute("commit")

    def set_pic(self, iid, pic, actor=None, via="admin"):
        """pic: an icon's name, a data: image, or None. The audit says "image", never its bytes."""
        short = lambda p: "image" if p and p.startswith("data:") else p
        old = self.identity(iid)["pic"]
        if pic == old:
            return
        self._tx()
        self.db.execute("update identities set pic=? where id=?", (pic, iid))
        aid = self._audit(actor, via, "identities", [{"path": [iid, "pic"], "from": short(old), "to": short(pic)}])
        self.db.execute("commit")
        return aid

    def new_key(self, iid, actor=None, via="admin", scopes=None):
        """Rotation: a new key, and every older key of this identity revoked. History keeps both."""
        self.identity(iid)
        last = self.db.execute("select scopes from credentials where identity_id=? order by created_at desc",
                               (iid,)).fetchone()
        scopes = scopes or (last["scopes"].split() if last else SCOPES)
        self._tx()
        try:
            gone = [r["id"] for r in self.db.execute(
                "select id from credentials where identity_id=? and revoked_at is null", (iid,))]
            self.db.execute("update credentials set revoked_at=? where identity_id=? and revoked_at is null",
                            (time.time(), iid))
            cid, key = self._key(iid, scopes)
            self._audit(actor, via, "identities", [{"path": [iid, "key"], "from": gone, "to": cid}])
            self.db.execute("commit")
        except BaseException:
            self.db.execute("rollback")
            raise
        return key

    def revoke(self, iid, actor=None, via="admin"):
        self.identity(iid)
        self._tx()
        gone = [r["id"] for r in self.db.execute(
            "select id from credentials where identity_id=? and revoked_at is null", (iid,))]
        self.db.execute("update credentials set revoked_at=? where identity_id=? and revoked_at is null",
                        (time.time(), iid))
        self._audit(actor, via, "identities", [{"path": [iid, "key"], "from": gone, "to": None}])
        self.db.execute("commit")

    def auth(self, key):
        """The identity behind a key, or None. Revocation counts at once."""
        if not key or not key.startswith("path_"):
            return None
        row = self.db.execute(
            "select c.id cid, c.key_hash, c.scopes, c.last_used_at, i.id iid, i.name, i.type from credentials c "
            "join identities i on i.id=c.identity_id where c.key_hash=? and c.revoked_at is null",
            (digest(key),)).fetchone()
        if not row or not hmac.compare_digest(row["key_hash"], digest(key)):
            return None
        now = time.time()
        if (row["last_used_at"] or 0) < now - 60:
            self.db.execute("update credentials set last_used_at=? where id=?", (now, row["cid"]))
        return {"identity_id": row["iid"], "credential_id": row["cid"], "name": row["name"], "type": row["type"],
                "scopes": row["scopes"].split()}

    # ---- documents ----

    def get(self, doc):
        if doc not in DOCS:
            raise KeyError(f"no document {doc}")
        row = self.db.execute("select value from docs where key=?", (doc,)).fetchone()
        return json.loads(row["value"]) if row else copy.deepcopy(DOCS[doc])

    def state(self):
        return {k: self.get(k) for k in DOCS}

    def written(self):
        """Only the documents ever written: the app uses its own defaults for the others."""
        return {r["key"]: json.loads(r["value"]) for r in self.db.execute("select key, value from docs")}

    def version(self):
        return self.db.execute("select coalesce(max(id), 0) v from audit").fetchone()["v"]

    def mutate(self, doc, f, actor, via, request_id=None, changes=None):
        """One transaction: read, change (f(value) -> new value, or leaf changes), diff, audit, write.
        Returns (value, audit id or None when nothing changed)."""
        self._tx()
        try:
            cur = self.get(doc)
            fresh = not self.db.execute("select 1 from docs where key=?", (doc,)).fetchone()
            if changes is not None:  # a never written document is absent at its root, not its default
                try:
                    new = apply(_NONE if fresh and all(not c["path"] for c in changes) else cur, changes)
                except Conflict:
                    c = changes[0]
                    if doc != "notes" or c["path"] or not all(isinstance(c.get(k), list) for k in ("from", "to")):
                        raise
                    new = merge_notes(cur, c["from"], c["to"])
            else:
                new = f(copy.deepcopy(cur))
            done = diff(cur, new)
            if not done:
                self.db.execute("rollback")
                return cur, None
            aid = self._coalesce(actor, via, doc, done) or self._audit(actor, via, doc, done, request_id)
            self.db.execute(
                "insert into docs values(?, ?, 1, ?, ?) on conflict(key) do update set value=excluded.value, "
                "version=version+1, updated_at=excluded.updated_at, updated_by=excluded.updated_by",
                (doc, json.dumps(new, ensure_ascii=False), time.time(), actor and actor["identity_id"]))
            self.db.execute("commit")
        except BaseException:
            self.db.execute("rollback")
            raise
        row = dict(self.db.execute("select * from audit where id=?", (aid,)).fetchone())
        for listener in self.listeners:
            listener(doc, row)
        return new, aid

    def _coalesce(self, actor, via, doc, done):
        """Typing sends a change per keystroke: the same writer on the same leaves within 30 s is one entry,
        from the first "from" to the last "to"."""
        last = self.db.execute("select * from audit order by id desc limit 1").fetchone()
        if via != "app" or not last or not actor or last["identity_id"] != actor["identity_id"] or last["via"] != via \
                or last["doc"] != doc or last["at"] < time.time() - 30:
            return None
        before = json.loads(last["changes"])
        if [c["path"] for c in before] != [c["path"] for c in done]:
            return None
        merged = [{k: v for k, v in (("path", b["path"]), ("from", b.get("from", _NONE)),
                                     ("to", d.get("to", _NONE))) if v is not _NONE} for b, d in zip(before, done)]
        self.db.execute("delete from audit where id=?", (last["id"],))  # re-insert: the version must grow
        return self.db.execute(
            "insert into audit(at, identity_id, credential_id, request_id, via, doc, changes) "
            "values(?, ?, ?, ?, ?, ?, ?)",
            (time.time(), last["identity_id"], last["credential_id"], last["request_id"], via, doc,
             json.dumps(merged, ensure_ascii=False))).lastrowid

    def note_history(self, id, limit=30):
        """What happened to one note, newest first, read from the audit: who, when, which fields (before, after)."""
        # ponytail: every entry holds all the notes before and after; index by note if the audit gets long.
        def pick(v):
            return next((n for n in v if same_id(n.get("id"), id)), None) if isinstance(v, list) else None
        out = []
        for r in self.db.execute("select * from audit where doc='notes' order by id desc"):
            for c in json.loads(r["changes"]):
                a, b = pick(c.get("from")), pick(c.get("to"))
                if a == b:
                    continue
                fields = {k: ((a or {}).get(k), (b or {}).get(k)) for k in ("title", "html", "color", "pin", "arch", "hu")
                          if ((a or {}).get(k) or None) != ((b or {}).get(k) or None)}
                if a and b and not fields:
                    continue
                out.append({"id": r["id"], "at": r["at"], "identity_id": r["identity_id"], "fields": fields,
                            "did": "added" if a is None else "deleted" if b is None else "changed"})
            if len(out) >= limit:
                break
        return out[:limit]

    def history(self, limit=50, doc=None, identity=None, since=0, before=None):
        q, args = "select a.*, i.name, i.type from audit a left join identities i on i.id=a.identity_id where a.id>?", [since]
        if doc:
            q, args = q + " and a.doc=?", args + [doc]
        if identity:
            q, args = q + " and (a.identity_id=? or i.name=?)", args + [identity, identity]
        if before:
            q, args = q + " and a.id<?", args + [before]
        rows = self.db.execute(q + " order by a.id desc limit ?", args + [min(int(limit), 500)])
        return [dict(r) | {"changes": json.loads(r["changes"])} for r in rows]


if __name__ == "__main__":  # self-check: python store.py
    s = Store(":memory:")
    me = s.auth(s.create_identity("Me", "user")[1])
    assert me and me["type"] == "user"
    s.mutate("events", lambda v: v | {"e1": {"title": "A", "date": "2026-01-01"}}, me, "app")
    v, aid = s.mutate("events", None, me, "app", changes=[{"path": ["e1", "title"], "from": "A", "to": "B"}])
    assert v["e1"]["title"] == "B" and aid
    assert len(s.history()) == 3  # identity created, e1 added, its title changed
    try:
        s.mutate("events", None, me, "app", changes=[{"path": ["e1", "title"], "from": "A", "to": "C"}])
        raise AssertionError("stale from must conflict")
    except Conflict:
        pass
    s.mutate("events", None, me, "app", changes=[{"path": ["e1", "title"], "from": "B", "to": "BC"}])
    assert s.history(1)[0]["changes"] == [{"path": ["e1", "title"], "from": "A", "to": "BC"}], s.history(1)
    iid = me["identity_id"]
    key2 = s.new_key(iid, me)
    assert s.auth(key2) and not s.auth("path_nope")
    s.revoke(iid, me)
    assert not s.auth(key2)
    assert apply({"a": 1}, [{"path": ["a"], "from": 1}]) == {}
    s.mutate("todos", None, me, "app", changes=[{"path": [], "to": [{"id": 1}]}])  # absent root, not []
    assert s.get("todos") == [{"id": 1}]
    assert diff({"x": [1]}, {"x": [1, 2]}) == [{"path": ["x"], "from": [1], "to": [1, 2]}]
    # Two writers on the notes: other notes and other fields merge, the same field is a conflict, a new heads-up stays.
    A, B = {"id": 1, "title": "a", "at": 1, "hu": {"text": "x"}}, {"id": 2, "title": "b"}
    A2, new = {**A, "html": "h", "at": 2, "hu": {"text": "y"}}, {"id": 3}
    read_ = {**A, "title": "A!", "at": 3, "hu": {"text": "x", "seen": True}}
    assert merge_notes([new, A2, B], [A, B], [read_, B]) == [new, {**A2, "title": "A!", "at": 3}, B]
    assert merge_notes([A2, B], [A, B], [A]) == [A2]  # deleted here, untouched there
    for now, to in (([{**A, "title": "z"}], [{**A, "title": "A!"}]), ([], [read_]), ([A2], [])):
        try:
            merge_notes(now, [A], to)
            raise AssertionError("must conflict")
        except Conflict:
            pass
    s.mutate("notes", lambda _: [A], me, "mcp")
    s.mutate("notes", lambda _: [{**A, "title": "t"}, B], me, "mcp")
    assert [(h["did"], list(h["fields"])) for h in s.note_history(1)] == [("changed", ["title"]), ("added", ["title", "hu"])]
    s.set_pic(iid, "data:image/png;base64,AAAA", me)
    assert s.identity(iid)["pic"].startswith("data:") and "AAAA" not in json.dumps(s.history(1))
    print("store ok")
