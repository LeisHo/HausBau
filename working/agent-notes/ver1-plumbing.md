# ver1 plumbing agent notes (2026-12-12)

- src/core/version.js: GAME_VERSIONS [0,1], LATEST 1, versionFromSearch, getGameVersion (read once). main.js: VERSION -> store.setStorageVersion, worker msg `version` -> generateLevel opts.version (default 0 in handleRequest), createPosterView({version}), attachInteraction({rightClickRotate}), textPxFor.
- Persistence: ver 0 keeps legacy names (IDB haubau-poster-game, LS haubau:prefs); ver N>0 = haubau-poster-game-vN and haubau:vN:*. resetProgress clears only the active version (ver 0 skips haubau:vN: keys). NOTE haubau:audio (audio/index.js, not mine) is shared; only ver-0 reset clears it.
- Render: posterView `v1` flag (o.version ?? level.version ?? getGameVersion()). ver 0 = old halftone/misregister/grain/text-hysteresis; textResolution(..., supersample) param (ver 0 passes default cap 4096, supersample 1 via main.textPxFor... note: main passes no supersample for ver 0 -> main passes supersample 1, cap 4096).
- Blur cause: three allocates texture storage once at first size; unfocused first render (2048 cap) then focused redraw reused the texture -> stayed small. Fix (ver 1): new CanvasTexture on resize, dispose old. Verified via __haubau.textInfo() canvas == need on levels 1-3.
- Texture: ver 1 never 'none' (seed-picked), amounts 0.13-0.15.
- Item 7 (render): no alpha on shapes anywhere (regions are flat opaque meshes; only rails 0.55 and selection halo are translucent). Any transparent look is mix-colour choice (rulesAdapter.regionColour -> mixing) - lead's call.
- Item 8: right-button drag rotate in interaction.js ('rspin'), ver 1 only (rightClickRotate flag), contextmenu suppressed, uses constrainRotation, one undo step.
- UI: version selector in archive chrome (both versions); Bauhaus GLYPHS_V1 (ver 1); button size from seed 44..92 within slot capacity (ver 1); global faint mute bottom-right (ver 1), above DEV button in dev mode.
