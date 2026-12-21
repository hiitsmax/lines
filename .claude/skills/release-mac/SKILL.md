---
name: release-mac
description: Build Lines from source and release it to this Mac, so Lines.app (the WebKit window on 127.0.0.1:8797) shows the change. Use when the user says "rilascia", "release", "build and release", "aggiorna l'app sul Mac" or wants to see a source change in the real app.
---

# Release Lines on this Mac

Lines.app (`~/Applications/Lines.app`, from `scripts/mac/build.sh`) is a `WKWebView` that shows the Next server on
127.0.0.1:8797. launchd (`com.hiitsmax.lines-next`) runs that server from
`~/Library/Application Support/Lines/next-runtime`. A source change reaches the app only after a release.

1. Run `git status --short`. The release ships the working tree as it is, uncommitted work included. Tell the user what it contains.
2. Run `npm run typecheck`. Next build ignores type errors (`ignoreBuildErrors`), so check them here. Stop if it fails.
3. Run `scripts/mac/release.sh` in the background (the build takes about a minute). It builds, swaps
   `next-runtime/.next`, keeps the build before in `.next.old`, restarts the launchd job and waits for :8797.
4. Tell the user to press ⌘R in Lines.app (View › Reload). Do not quit the app for them.
5. If the server does not come up, read `~/Library/Logs/Lines/next.err`. To undo, swap `.next` and `.next.old` in
   `next-runtime` and run `launchctl kickstart -k gui/$(id -u)/com.hiitsmax.lines-next`.

The app shell itself (`scripts/mac/Lines.swift`, `icon.svg` → `icon.png`) changes only with `scripts/mac/build.sh`.
Lines.app shows the new shell and icon after the user quits and opens it again.

Test UI changes in WebKit terms: Lines.app is WebKit, not Chromium. Some layouts (for example `flex: 1` in an
auto-height column) work in Chromium and collapse in WebKit.

Not here: the iPhone PWA over Tailscale (`npm run iphone`) and the reader PWA (`scripts/pwa/build.sh`, launchd
`com.hiitsmax.lines-pwa`). These are other releases.
