// @ts-check
// Game version (feedback round). ver 0 = original deliverable, ver 1 = first edit round. Read once at boot from ?ver=.
export const GAME_VERSIONS = Object.freeze([0, 1]);
export const LATEST_VERSION = 1;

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
