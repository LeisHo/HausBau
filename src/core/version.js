// @ts-check
// Game version (pushed batch). ver 0 = original deliverable, ver 1 = new look on the original levels, ver 2 = new levels. Read once at boot from ?ver=.
export const GAME_VERSIONS = Object.freeze([0, 1, 2]);
export const LATEST_VERSION = 2;

/** Level-generator revision used by a game version (ver 1 keeps the original levels). @param {number} v */
export const generatorVersionFor = (v) => (v >= 2 ? 1 : 0);

/** Parse `?ver=` from a search string; unknown/invalid/missing falls back to the latest version. @param {string} [search] */
export function versionFromSearch(search = '') {
  let raw;
  try { raw = new URLSearchParams(search).get('ver'); } catch { raw = null; }
  if (raw === null || !/^\d+$/.test(raw.trim())) return LATEST_VERSION;
  const n = Number(raw.trim());
  return GAME_VERSIONS.includes(n) ? n : LATEST_VERSION;
}

/** @type {number|null} */
let current = null;

/** The active game version, parsed once from location.search. */
export function getGameVersion() {
  if (current === null) current = versionFromSearch(globalThis.location?.search ?? '');
  return current;
}

/** Test hook. @param {number|null} v */
export function setGameVersionForTest(v) { current = v; }
