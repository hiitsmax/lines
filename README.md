# Lines

**Time moves in one direction. We walk many paths in that same direction.**

Lines is a personal life timeline drawn like a metro map. Every part of your life is a coloured line:
work, study, people, wellbeing, travel, side projects. They run side by side, newest at the top, Today
near the top. You see the road you walked on each line, and what you keep in mind ahead.

![Time moves in one direction. We keep many paths open in that same direction.](docs/media/claim.gif)

**[Try it in your browser →](https://hiitsmax.github.io/lines/)** (desktop, trackpad) · ▶ [Watch the 30-second launch video](docs/media/launch.mp4)

> [!WARNING]
> **Vibe-coded on a Sunday afternoon.** This whole repo was built in one day with AI agents
> (Claude Code, with GPT in Codex and ChatGPT as a second opinion). Nobody has reviewed the code yet.
> Take the code quality with a grain of salt and look at the idea: issues and ideas are welcome.

## Run it locally

Needs Node 23.6 or newer.

```bash
npm ci
npm run demo
```

Then open http://localhost:5180. The demo is the life of a fictional person (`src/data.ts`). It runs in
the browser only, keeps your changes in memory, and needs no server. Desktop only, with a trackpad.

## What you can do

- **Pinch to zoom** between four levels of detail, like Photos on the iPhone:
  **Big things** (what defines a path), **Main things** (what you care about),
  **All things** (what helps the main things), **Trivial things** (what just has to get done).
- **Pinch over a line** to enter that path and see its sub-paths. Pinch out to go back home.

| Four levels of detail | Into a path |
| --- | --- |
| ![Pinch from Big things to Trivial things](docs/media/levels.gif) | ![Pinch into People](docs/media/enter-a-path.gif) |

- **Interchanges**: one event on several paths links those lines (a trip with your partner is on
  Travel and on People).
- **Periods**: drag along a line (or use **+ Period**) to mark a stretch of time, like a thesis or a
  season of a project.
- **Swipe sideways** to the other pages: **notes** on the right (tags, colours, links to events and paths). On the left: the **manifesto** and **settings**.
- **Settings**: rename paths, pick emoji and colours, decide which level each kind of event lives on,
  and which level opens at which hour of the week.

![Swipe from home to the other pages](docs/media/pages.gif)

## Full setup: your own data

The app can keep your real timeline in a local SQLite store, with every change saved with who made it.

```bash
python3 -m venv .venv && source .venv/bin/activate   # Python 3.11+
pip install -r server/requirements.txt
npm run server        # API on 127.0.0.1:8771, MCP on 127.0.0.1:8772
npm run dev           # the app on http://localhost:5173, starts empty
```

The server writes your owner key to `~/.config/lines/user.key`; the Vite proxy adds it to every request,
so the key never reaches the page.

### On your iPhone (PWA)

With the server running and [Tailscale](https://tailscale.com) on the Mac and the iPhone:

```bash
npm run iphone
```

It builds the app with Next.js (`app/`, the same `src/`), serves it on 127.0.0.1:8797 only, and opens it
to your tailnet over HTTPS with Tailscale Serve (port 10000). Open the address it prints in Safari, then
Share › Add to Home Screen. Only your own Tailscale login can read or write; the key stays on the Mac.

### Optional: let an agent read and write your timeline

Everything you can do in the UI, an agent can do over MCP (`http://127.0.0.1:8772/mcp`): paths, events,
periods, notes, settings. Each agent gets its own identity and key:

```bash
python server/lines_server.py identity "Claude Code" --type agent --key-file ~/.config/lines/claude.key --bearer
```

`server/GUIDE.md` is what the agent reads: how Lines represents a life, and the usual mistakes.
Changes are also sent out as MCP events through [dots-bridge](https://github.com/uezo/dots-bridge), so an
agent can follow your timeline as it changes. In **Settings › Identities** you see every key and the full
history of who changed what.

### Use it with your agents

This repo is also a plugin marketplace. The plugins add the MCP server and a skill with `server/GUIDE.md`;
each agent reads its key from its own environment variable (`LINES_CLAUDE_CODE_KEY`, `LINES_CODEX_KEY`).

- **Claude Code:** `/plugin marketplace add hiitsmax/lines`, then `/plugin install lines@lines`.
- **Codex:** `codex plugin marketplace add hiitsmax/lines`, then `codex plugin add lines@lines`.
- **ChatGPT and its agent:** the plugin in `plugins/chatgpt/`, over an OpenAI Secure MCP Tunnel that exposes only `/mcp`, and MCP
  events through dots-bridge.

Keys, identities and every step: [docs/agents.md](docs/agents.md).

## Lines on a Nokia 301

A small read-only app (`phone/`, Java ME, CLDC 1.1) shows your timeline on a Nokia 301 (RM-840): the home with your paths side by side, the four levels of detail, a path, an event. A relay (`relay/`, Node) serves it your timeline from the local store.

| Home | A path | An event |
| --- | --- | --- |
| ![Home](phone/preview/2-home-big.png) | ![A path](phone/preview/4-persone.png) | ![An event](phone/preview/5-event.png) |

(Previews are rendered on the host from the fictional demo.)

**Build.** You need a [s40homebrew](https://github.com/s40homebrew/s40) checkout set up with its `tools/setup.py` (JDK 8 and the J2ME tools). `phone/sdk.lock` names the commit it was built with; no patches are needed.

```bash
S40_HOME=/path/to/s40/homebrew phone/build.sh     # the jar: $S40_HOME/dist/lines_mini/LinesMini.jar
S40_HOME=/path/to/s40/homebrew phone/tests/check.sh
```

`build.sh` puts the relay URL and token from `~/.config/lines/phone.env` (or `$LINES_ENV`) into the jar's manifest. Without that file the app builds with no sync. Treat the jar like a password: it holds the token.

**Relay.** It reads the store `data/path.db` (or `$LINES_DB`) read only, and answers `GET /lines` with `Authorization: Bearer <token>` on 127.0.0.1:8775.

```bash
relay/start.sh        # relay, then a Cloudflare quick tunnel (needs cloudflared) once /health answers
relay/stop.sh
npm test              # includes the export and the relay's auth
```

The first start makes `~/.config/lines/relay.env` (mode 600) with a random `LINES_TOKEN`, and writes the tunnel URL as `LINES_URL`. Copy that file to `~/.config/lines/phone.env` (start.sh keeps its URL current once it exists), and rebuild the jar after a new URL.

**Phone setup.** Copy the jar to the phone and open it to install it, then start Lines. Sync is in the menu (key 3), at start, and every 15 minutes in the background. To skip the permission prompts the app sets network and card access to "always" for its own run only (`phone/src/LinesSec.java`, the SDK's security-patch method). The addresses it patches are those of RM-840 firmware 02.51.

## Code map

| Where | What |
| --- | --- |
| `src/model.ts` | Start here: how events become rows, lines and levels. |
| `src/types.ts` | The shapes of the data: paths, events, periods, notes, settings. |
| `src/App.tsx` | The shell: places, pages side by side, history, the swipe between pages. |
| `src/timeline/` | The line: `LineView.tsx` (zoom, hover, open event, period drawing), `tracks.tsx` (the SVG), `rows.tsx` (the list), `geometry.ts` and `time.ts` (pure layout), `usePinch.ts`. |
| `src/pages/` | The manifesto, and where the pages sit (`pages.ts`, `pan.tsx`). |
| `src/settings/` | Settings, identities and the opening level. |
| `src/lib/` | Small shared helpers: date labels, ids. |
| `src/notes.tsx` | The notes page. |
| `src/paging.ts` | Sideways swipe between pages. |
| `phone/` | The Nokia 301 app (Java ME), its host tests and `vendor/` (SDK sources it builds with). |
| `relay/` | The phone's relay and export (TypeScript, Node type stripping): `db.ts`, `transform.ts`, `tsv.ts`, `export.ts`, `relay.ts`. |
| `src/storage.ts` | Sync with the server, sending only what changed (or the in-memory demo). |
| `src/data.ts` | The fictional demo life. |
| `server/lines_server.py` | Local API for the app and MCP server for agents. |
| `server/store.py` | SQLite store: documents, audit, identities and keys. |
| `plugins/` | The Claude Code, Codex and ChatGPT plugins (marketplaces in `.claude-plugin/` and `.agents/plugins/`). |
| `docs/` | Product and design notes, and [agents.md](docs/agents.md). |
| `scripts/check.mjs` | A few asserts on the model: `npm test`. `npm run typecheck` runs TypeScript. |

## License

MIT. Fonts come from Fontsource under their own licenses (SIL Open Font License).
