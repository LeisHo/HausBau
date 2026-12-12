// Live-tunable runtime values. Production code reads these defaults; the dev panel (haubauPanel.js) mutates them in place.
// Keep this file free of panel code so it stays in the production bundle at negligible cost.
export const TUNABLES = {
  panMs: 1700,          // camera pan between posters (main.js advance)
  focusMs: 1100,        // camera move for archive open / focus (main.js)
  holdMs: 2000,         // hold on a solved poster before panning; read when a level binds (controller)
  archivePadding: 1.2,  // archive grid margin, in units of the grid gap (render/archive.js gridView)
  physics: {},          // overrides merged into a live run's world.params (rulesAdapter.createRun); empty = shipped defaults
};
