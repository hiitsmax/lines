---
name: release-plugin
description: Release the Lines plugin and its MCP server to the agents (Claude Code, Codex, ChatGPT), so they use the new skill text and the new tools. Use when the user says "rilascia il plugin", "aggiorna il plugin", "deploy su ChatGPT", or after a change to server/GUIDE.md, plugins/ or the tools in server/lines_server.py.
---

# Release the Lines plugin

The plugin is the same skill for three agents, plus the MCP server they call.

| Part | Where | Who reads it |
|---|---|---|
| Skill text | `server/GUIDE.md` = `plugins/{claude-code,codex,chatgpt}/skills/lines/SKILL.md` (after the front matter) | each agent |
| Version | `plugins/claude-code/.claude-plugin/plugin.json`, `plugins/codex/.codex-plugin/plugin.json`, `plugins/chatgpt/plugin.json` | update checks |
| Tools | `server/lines_server.py` on 127.0.0.1:8772/mcp (the app API is 8771) | all agents |

Claude Code and Codex install from GitHub `hiitsmax/lines`, branch **main**. ChatGPT installs only from a zip
that the user uploads.

## 1. Check

1. The skill text: change `server/GUIDE.md`, then put the same text in the three `SKILL.md` files.
2. Give the three `plugin.json` files the same new version. Claude Code updates a plugin only when the version changes.
3. Run `npm test`. It checks "plugin skills match the guide". Stop if it fails.

## 2. The server (when `server/lines_server.py` changed)

launchd `com.broski.path` runs `lines/server/lines_server.py` with `LINES_DATA` = `timeline/data` and
`LINES_CONF` = `~/.config/path` (the real data and keys; the label and folders keep the old name "path").

```bash
launchctl kickstart -k gui/$(id -u)/com.broski.path
```

Then read the last lines of `timeline/data/server.log` ("Lines (real): …") and check the tools:

```bash
curl -s -X POST http://127.0.0.1:8772/mcp -H "Authorization: Bearer $LINES_CLAUDE_CODE_KEY" \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | python3 -c "import json,sys; print(len(json.load(sys.stdin)['result']['tools']), 'tools')"
```

To undo, the plist before the switch is `timeline/data/com.broski.path.plist.bak`.

## 3. GitHub

Commit and push only when the user asks. The marketplaces read **main**: if you work on a branch, ask before
you push it to main (`git push origin HEAD:main`, only as a fast-forward).

## 4. Claude Code and Codex

```bash
claude plugin marketplace update lines && claude plugin update lines@lines
timeout 90 codex plugin marketplace upgrade lines
```

Check: `grep` a new line of the skill in `~/.claude/plugins/cache/lines/lines/<version>/skills/lines/SKILL.md`
and in `~/.codex/plugins/cache/lines/lines/<version>/skills/lines/SKILL.md`. Claude Code applies it in new
sessions. (`codex plugin list` is slow: do not wait on it.)

## 5. ChatGPT

The zip needs `.app.json` with the app id (`asdk_app_…`). Codex keeps a copy of the plugin uploaded to ChatGPT
in `~/.codex/plugins/cache/created-by-me-remote/lines/<version>/`, with that file. Never print the id.

```bash
cp "$(ls -d ~/.codex/plugins/cache/created-by-me-remote/lines/*/.app.json | tail -1)" plugins/chatgpt/.app.json
mkdir -p dist && rm -f dist/lines-chatgpt.zip
(cd plugins/chatgpt && zip -qr ../../dist/lines-chatgpt.zip . -x '.DS_Store')
rm plugins/chatgpt/.app.json
```

`dist/` is not in git. The upload changes the user's ChatGPT account: ask first, or give the zip to the user.
Upload `dist/lines-chatgpt.zip` in ChatGPT (the browser pane is signed in):

- **Lines is already there** (the usual case): `chatgpt.com/plugins`, search "Lines", **⋯ › Impostazioni ›
  Visualizza dettagli**, then **⋯ › Modifica**, then **⋯ › Carica nuova versione**, and set the zip on its
  file input (`find` with `type="file"`, then `file_upload`). It says "Nuova versione caricata": nothing
  else to publish. **Plugins › Add › Upload plugin archive** refuses it ("Esiste già un plugin denominato
  `lines`"). Never use **Elimina plugin** for this.
- **First time:** **Plugins › Aggiungi › Carica l'archivio del plugin**, then **Install plugin**.

Check that the plugin page shows the new **Versione** and that the app "Path" is still **Connessa**. Check: in the dot's chat, `@Lines` and ask it to call `whoami`. After the upload, Codex shows the new
version under `created-by-me-remote`.

The tunnel (ChatGPT → 8772) and the identities are in `docs/agents.md`. A release does not change them.
