"""Two agents at work on the notes, over MCP, on the demo server (npm run demo:agents). It is the check of the
identity, heads-up and history tools, and a demo to watch: the changes arrive in the open app.
  python server/check_agents.py [seconds between the steps]"""

import asyncio
import base64
import sys
from pathlib import Path

from fastmcp import Client
from fastmcp.client.transports import StreamableHttpTransport
from fastmcp.exceptions import ToolError

KEYS = Path(__file__).resolve().parent.parent / "data" / "demo"
PAUSE = float(sys.argv[1]) if len(sys.argv) > 1 else 0


def agent(name):
    key = (KEYS / f"{name}.key").read_text().strip()
    return Client(StreamableHttpTransport("http://127.0.0.1:8782/mcp", headers={"Authorization": f"Bearer {key}"}))


async def refused(call):
    try:
        await call
    except ToolError as exc:
        return str(exc)
    raise AssertionError("must be refused")


async def main():
    async with agent("Claude") as claude, agent("Codex") as codex:
        async def do(who, tool, **args):
            r = (await who.call_tool(tool, args)).structured_content
            return r["result"] if set(r) == {"result"} else r

        me = await do(codex, "whoami")
        assert me["name"] == "Codex" and "ghost" in me["icons"], me
        await do(codex, "update_identity", icon="ghost")
        assert (await do(codex, "whoami"))["picture"] == "ghost"
        for bad in ({"icon": "nope"}, {"name": "Claude"}, {"name": "you"}, {},
                    {"picture": "data:image/svg+xml;base64,PHN2Zz4="},
                    {"picture": "data:image/png;base64," + base64.b64encode(b"not a png").decode()}):
            await refused(codex.call_tool("update_identity", bad))
        await asyncio.sleep(PAUSE)

        note = next(n for n in await do(claude, "get_notes") if n["title"] == "Fieldnote 1.0")
        first = "Search moves to 1.1: is that fine for the beta users who asked for it?"
        await do(claude, "update_note", id=note["id"], html=note["html"] + "<h2>For 1.1</h2><ul><li>Search</li></ul>", heads_up=first)
        got = next(n for n in await do(codex, "get_notes") if n["id"] == note["id"])
        assert "<h4>For 1.1</h4>" in got["html"], got["html"]  # as the app writes a subheading
        assert got["edited_by"] == "Claude" and got["heads_up"] == {"by": "Claude", "text": first, "read": False}, got
        assert "140" in await refused(claude.call_tool("update_note", {"id": note["id"], "heads_up": "x" * 141}))
        await asyncio.sleep(PAUSE)

        second = "Three beta users answered: two can wait for search, one cannot"
        await do(codex, "update_note", id=note["id"], heads_up=second)  # alone: the note's editor stays Claude
        got = next(n for n in await do(claude, "get_notes") if n["id"] == note["id"])
        assert got["edited_by"] == "Claude" and got["heads_up"]["by"] == "Codex", got
        past = await do(claude, "get_note_history", id=note["id"])
        assert [(p["by"], p.get("heads_up")) for p in past[:2]] == [("Codex", second), ("Claude", first)], past
        assert past[1]["changed"]["text"][1].endswith("For 1.1 Search"), past[1]
        print("ok agents: identity, heads-ups, history")


asyncio.run(main())
