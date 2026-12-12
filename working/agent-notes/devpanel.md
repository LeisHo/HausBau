# devpanel agent notes (2026-12-12)
- Vendored template -> src/devpanel/{devpanel.css, devpanel.markup.html, devpanel.js(classic script, loaded via ?raw), index.js(startDevPanel), haubauPanel.js, tunables.js}.
- Seams: src/devpanel/tunables.js (panMs, focusMs, holdMs, archivePadding, physics{}); main.js reads them; rulesAdapter.createRun applies physics overrides; archive.js gridView margin; main.js __haubau hooks (regenerateCurrent, setVolume, posterToScreen, ballPose).
- Status: see bottom.
- Status 02:27: DONE. build ok, eslint src clean, vitest 149 pass, browser-verified (panel, D key, mobile row, physics override, overlay, persistence). Server stopped.
