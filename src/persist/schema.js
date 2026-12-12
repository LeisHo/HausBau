// @ts-check
// Versioned save schema: record factories, strict validators, migration pipeline.
import { deriveSeed } from '../core/rng.js';

export const SAVE_VERSION = 1;

/**
 * @typedef {Object} CameraState
 * @property {'play'|'archive'} mode
 * @property {number} focusLevel
 * @property {number} archiveScrollY
 * @property {number} zoom
 *
 * @typedef {Object} SessionRecord
 * @property {number} version
 * @property {string} sessionId
 * @property {string} seed 128-bit hex
 * @property {number} createdAt
 * @property {number} updatedAt
 * @property {'landscape'|'portrait'} posterOrientation
 * @property {number} currentLevel
 * @property {number} highestCompleted
 * @property {number[]} archiveOrder
 * @property {CameraState} camera
 * @property {Record<string, any>} prefs
 *
 * @typedef {Object} PlayerState
 * @property {Record<string, {x:number, y:number, rot:number}>} transforms
 * @property {any[]} undo
 * @property {number} runs
 *
 * @typedef {Object} PosterRecord
 * @property {number} version
 * @property {string} sessionId
 * @property {number} level
 * @property {any} levelData
 * @property {PlayerState} player
 * @property {boolean} completed
 * @property {number|null} completedAt
 * @property {Record<string, {x:number, y:number, rot:number}>|null} solvedTransforms
 */

/** @param {{sessionId:string, seed:string, orientation:'landscape'|'portrait', now?:number}} a @returns {SessionRecord} */
export function createSessionRecord({ sessionId, seed, orientation, now = Date.now() }) {
  return {
    version: SAVE_VERSION,
    sessionId,
    seed,
    createdAt: now,
    updatedAt: now,
    posterOrientation: orientation,
    currentLevel: 1,
    highestCompleted: 0,
    archiveOrder: [],
    camera: { mode: 'play', focusLevel: 1, archiveScrollY: 0, zoom: 1 },
    prefs: {},
  };
}

/** @param {{sessionId:string, level:number, levelData:any}} a @returns {PosterRecord} */
export function createPosterRecord({ sessionId, level, levelData }) {
  return {
    version: SAVE_VERSION,
    sessionId,
    level,
    levelData,
    player: { transforms: {}, undo: [], runs: 0 },
    completed: false,
    completedAt: null,
    solvedTransforms: null,
  };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);

/** @returns {{ok:boolean, errors:string[]}} */
function result(errors) {
  return { ok: errors.length === 0, errors };
}

/** @param {any} t */
function checkTransforms(t, path, errors) {
  if (!isObj(t)) { errors.push(`${path} must be an object`); return; }
  for (const [id, v] of Object.entries(t)) {
    if (!isObj(v) || !isNum(v.x) || !isNum(v.y) || !isNum(v.rot)) errors.push(`${path}.${id} must be {x,y,rot} numbers`);
  }
}

/** @param {any} o */
export function validateSession(o) {
  /** @type {string[]} */
  const e = [];
  if (!isObj(o)) return result(['session must be an object']);
  if (o.version !== SAVE_VERSION) e.push(`version must be ${SAVE_VERSION}`);
  if (typeof o.sessionId !== 'string' || !o.sessionId) e.push('sessionId must be a non-empty string');
  if (typeof o.seed !== 'string' || !/^[0-9a-f]{32}$/.test(o.seed)) e.push('seed must be 32 lowercase hex chars');
  if (!isNum(o.createdAt)) e.push('createdAt must be a number');
  if (!isNum(o.updatedAt)) e.push('updatedAt must be a number');
  if (o.posterOrientation !== 'landscape' && o.posterOrientation !== 'portrait') e.push("posterOrientation must be 'landscape'|'portrait'");
  if (!isInt(o.currentLevel) || o.currentLevel < 1) e.push('currentLevel must be an integer >= 1');
  if (!isInt(o.highestCompleted) || o.highestCompleted < 0) e.push('highestCompleted must be an integer >= 0');
  if (!Array.isArray(o.archiveOrder) || !o.archiveOrder.every(isInt)) e.push('archiveOrder must be an integer array');
  const c = o.camera;
  if (!isObj(c)) e.push('camera must be an object');
  else {
    if (c.mode !== 'play' && c.mode !== 'archive') e.push("camera.mode must be 'play'|'archive'");
    if (!isNum(c.focusLevel)) e.push('camera.focusLevel must be a number');
    if (!isNum(c.archiveScrollY)) e.push('camera.archiveScrollY must be a number');
    if (!isNum(c.zoom)) e.push('camera.zoom must be a number');
  }
  if (!isObj(o.prefs)) e.push('prefs must be an object');
  return result(e);
}

/** @param {any} o */
export function validatePoster(o) {
  /** @type {string[]} */
  const e = [];
  if (!isObj(o)) return result(['poster must be an object']);
  if (o.version !== SAVE_VERSION) e.push(`version must be ${SAVE_VERSION}`);
  if (typeof o.sessionId !== 'string' || !o.sessionId) e.push('sessionId must be a non-empty string');
  if (!isInt(o.level) || o.level < 1) e.push('level must be an integer >= 1');
  if (!isObj(o.levelData)) e.push('levelData must be an object');
  const p = o.player;
  if (!isObj(p)) e.push('player must be an object');
  else {
    checkTransforms(p.transforms, 'player.transforms', e);
    if (!Array.isArray(p.undo)) e.push('player.undo must be an array');
    if (!isInt(p.runs) || p.runs < 0) e.push('player.runs must be an integer >= 0');
  }
  if (typeof o.completed !== 'boolean') e.push('completed must be a boolean');
  if (o.completedAt !== null && !isNum(o.completedAt)) e.push('completedAt must be a number or null');
  if (o.solvedTransforms !== null) checkTransforms(o.solvedTransforms, 'solvedTransforms', e);
  return result(e);
}

/**
 * Migration steps: MIGRATIONS[kind][n] converts a version-n record to version n+1.
 * Version 0 = hypothetical pre-release shape (no version field).
 */
const MIGRATIONS = {
  session: {
    /** v0: { seed, level, done:number[], orient, created } */
    0: (o) => {
      const done = Array.isArray(o.done) ? o.done.filter(isInt) : [];
      const created = isNum(o.created) ? o.created : 0;
      return {
        version: 1,
        sessionId: deriveSeed(String(o.seed), 'session').slice(0, 16),
        seed: o.seed,
        createdAt: created,
        updatedAt: created,
        posterOrientation: o.orient === 'portrait' ? 'portrait' : 'landscape',
        currentLevel: isInt(o.level) ? o.level : 1,
        highestCompleted: done.length ? Math.max(...done) : 0,
        archiveOrder: done.slice().sort((a, b) => a - b),
        camera: { mode: 'play', focusLevel: isInt(o.level) ? o.level : 1, archiveScrollY: 0, zoom: 1 },
        prefs: {},
      };
    },
  },
  poster: {
    /** v0: { sessionId, level, data, positions, done } */
    0: (o) => ({
      version: 1,
      sessionId: o.sessionId,
      level: o.level,
      levelData: o.data,
      player: { transforms: isObj(o.positions) ? o.positions : {}, undo: [], runs: 0 },
      completed: !!o.done,
      completedAt: null,
      solvedTransforms: o.done && isObj(o.positions) ? o.positions : null,
    }),
  },
};

/**
 * Bring a stored record up to SAVE_VERSION. Never throws; the result is not validated.
 * @param {any} obj
 * @param {'session'|'poster'} [kind]
 * @returns {{ok:true, value:any, fromVersion:number, migrated:boolean} | {ok:false, reason:'not-object'|'bad-version'|'future-version'|'no-migration'|'migration-failed', version?:number}}
 */
export function migrate(obj, kind = 'session') {
  if (!isObj(obj)) return { ok: false, reason: 'not-object' };
  const from = obj.version === undefined ? 0 : obj.version;
  if (!isInt(from) || from < 0) return { ok: false, reason: 'bad-version' };
  if (from > SAVE_VERSION) return { ok: false, reason: 'future-version', version: from };
  let cur = obj;
  let v = from;
  while (v < SAVE_VERSION) {
    const step = MIGRATIONS[kind]?.[v];
    if (!step) return { ok: false, reason: 'no-migration', version: v };
    try {
      cur = step(cur);
    } catch {
      return { ok: false, reason: 'migration-failed', version: v };
    }
    if (!isObj(cur) || cur.version !== v + 1) return { ok: false, reason: 'migration-failed', version: v };
    v = cur.version;
  }
  return { ok: true, value: cur, fromVersion: from, migrated: from < SAVE_VERSION };
}
