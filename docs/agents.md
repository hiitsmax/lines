# Use Lines with your agents

The Lines server (`npm run server`) has an MCP endpoint at `http://127.0.0.1:8772/mcp`. Every action of
the app is a tool there. Each agent gets its own identity and key, so the history shows who changed what.
The plugins below add that MCP server and a skill with `server/GUIDE.md` (how Lines represents a life).

Keys stay on your machine. The plugins read them from an environment variable; never put a key in a file
that you commit.

## 1. Make one identity per agent

```bash
python server/lines_server.py identity "Claude Code" --type agent --key-file ~/.config/lines/claude-code.key
python server/lines_server.py identity "Codex" --type agent --key-file ~/.config/lines/codex.key
```

Each key file holds only the key (mode 600). Run the command again to rotate a key: the old one stops
working. In **Settings › Identities** you see every identity and revoke it.

Each identity has a name and a face. Press the face in **Settings › Identities** to pick an icon or upload an
image; an agent can choose its own with the `update_identity` tool. If an agent changed its name, rotate its key
with the new name.

To try agents without your own data, run `npm run demo:agents` (the demo life on a server of its own), open
http://localhost:5180/#notes, and in another terminal run `npm run demo:agents:act`: two agents set a face,
edit a note and leave heads-ups on it.

## 2. Export the keys

Each agent reads its own variable. Add this to `~/.zshenv` (or your shell's equivalent): it reads the key
files when the shell starts, so no key is written in the shell config.

```bash
[ -r ~/.config/lines/claude-code.key ] && export LINES_CLAUDE_CODE_KEY="$(cat ~/.config/lines/claude-code.key)"
[ -r ~/.config/lines/codex.key ] && export LINES_CODEX_KEY="$(cat ~/.config/lines/codex.key)"
```

Desktop apps on macOS do not always read your shell config. If an app does not see the variable, also
run `launchctl setenv NAME "$(cat FILE)"` (for example from a login LaunchAgent) and restart the app.

## 3. Claude Code

```text
/plugin marketplace add hiitsmax/lines
/plugin install lines@lines
```

Or from a terminal: `claude plugin marketplace add hiitsmax/lines && claude plugin install lines@lines`.
The plugin adds the MCP server `lines` (tools `mcp__plugin_lines_lines__*`, header
`Authorization: Bearer ${LINES_CLAUDE_CODE_KEY}`) and the skill `lines:lines`. Check it:

```bash
claude -p "Call the lines whoami tool and tell me the name" --allowedTools "mcp__plugin_lines_lines__whoami"
```

## 4. Codex

```bash
codex plugin marketplace add hiitsmax/lines
codex plugin add lines@lines
```

The plugin adds the MCP server `lines` (bearer token from `LINES_CODEX_KEY`) and the skill `lines`.
`codex doctor` tells you if the variable is missing. Check it:

```bash
codex exec "Call the lines whoami tool and tell me the name"
```

To point the plugin at another address, add `[mcp_servers.lines]` with your own `url` and
`bearer_token_env_var` to `~/.codex/config.toml`: it replaces the plugin's server of the same name.

## 5. ChatGPT and its agent (the dot)

ChatGPT runs in the cloud, so it reaches your local server through an
[OpenAI Secure MCP Tunnel](https://platform.openai.com/settings/organization/tunnels): `tunnel-client`
on your machine opens an outbound connection, and nothing on your machine listens on the internet.

1. **Identity.** Make an identity for the dot, with the key as a header value:
   `python server/lines_server.py identity "My dot" --type agent --key-file ~/.config/lines/dot.auth --bearer`
   (the file holds `Bearer <key>`).
2. **Tunnel.** Create a tunnel on the Tunnels page and a restricted runtime API key (Tunnels: Read + Use).
   Connect only the MCP endpoint, never the app API on 8771. The tunnel adds the dot's key to every
   request, so ChatGPT itself needs no authentication:

   ```bash
   export MCP_EXTRA_HEADERS="Authorization: file:$HOME/.config/lines/dot.auth"
   export MCP_OAUTH_DISCOVERY=disabled
   tunnel-client runtimes connect --alias lines --tunnel-id tunnel_… \
     --mcp-server-url http://127.0.0.1:8772/mcp --runtime-api-key file:$HOME/.config/tunnel-client/runtime.key
   tunnel-client runtimes status lines
   ```

   `connect` rewrites the runtime profile, so set these variables every time you connect (a small script
   that sources an env file works well).
3. **MCP app.** In ChatGPT, open **Plugins › Add › Add a custom MCP server**, pick your tunnel, choose
   **No authentication**, and connect it. This app is only the connection.
4. **Plugin.** The plugin wraps that app with the Lines skill, the name and the icon
   ([`plugins/chatgpt/`](../plugins/chatgpt), Agent Plugins 1.0 format). Find your app's id (`asdk_app_…`)
   in its page under Settings › Plugins, write it in `.app.json` next to `plugin.json`, then zip the folder:

   ```bash
   cd plugins/chatgpt
   printf '{ "apps": { "lines": { "id": "asdk_app_YOUR_APP_ID" } } }\n' > .app.json
   zip -r ../../lines-chatgpt.zip . && rm .app.json
   ```

   Upload it with **Plugins › Add › Upload plugin archive**, then **Install plugin**. In the dot's chat,
   type `@Lines` and ask it to call `whoami`: it must answer with the dot's identity name.
5. **Events to the dot.** The server sends every change as an MCP event (`app.message.created`,
   channel `lines`) through [dots-bridge](https://github.com/uezo/dots-bridge), configured in
   `~/.config/lines/bridge.toml`. The Lines plugin itself carries the event tools: ask the dot to
   subscribe to `app.message.created` on channel `lines` of this plugin. Each event lists the changes in words; the dot
   closes it with `reply_to_app`. Its own changes are never sent back to it. The server renews the
   subscription before it expires.

Check the round trip: change something in the app (or from Claude Code), wait about 20 seconds, and look
in **Settings › Identities** (Activity) for the dot's reply.
