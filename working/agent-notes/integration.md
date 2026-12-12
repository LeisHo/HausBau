# integration agent notes (resume here)

## Done (code, pre-browser)
- Worker: src/level/levelWorker.js (entry), src/level/levelWorkerCore.js (handleRequest, createLevelClient, languageFor). main.js uses it; falls back to main-thread import if Worker missing.
- main.js: generator no longer in the main bundle; judge imported statically; prefetchNext(level) on bindGame(play); prefetched Map (kept off the wall, persisted via savePoster, restored in start()); building Map dedupes; wait state = loading.is-wait overlay (transparent, bottom mark) in advance(). DEV: ?fixture=1 uses fixtures; __haubau.goto(level0).
- rulesAdapter.syncLive uses judge.syncKinematic (prev inputs kept in world.kinPrev; world.builtFrom set in buildWorld).
- posterView swatch: palette targets render one stripe per colour.
- copy.js: grid cue only added if it fits maxLines; overflow = mandatory-only. Test added in tests/text.test.js.

## TODO
- worker protocol test, browser pass, screenshots (working/screenshots), docs/PROJECT_LOG entry, full test run.

## Final status (all done)
- Browser: level 0 self-win and pan, level 1 real drags win, Start toggle cycle, Undo from level 3, Archive from level 1, archive open/replay/back, refresh restore, sweep of levels 3-6,8,9,14,19-21,25,30,40 via solveCurrent all 'holding', level 26 live move wins.
- Tests: 14 files, 219 passed (77 s); eslint clean; vite build ok (worker chunk emitted).
- Remaining: palette name is only shown on the poster ~40% of the time (copy side); some fine print overlaps a movable shape at its start position; level 0 shows the mute button although data says controls.mute:false (runtime always shows mute).
