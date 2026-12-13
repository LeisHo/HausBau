// @ts-check
import { describe, it, expect } from 'vitest';
import { GAME_VERSIONS, LATEST_VERSION, generatorVersionFor, versionFromSearch } from '../src/core/version.js';
import { dbNameFor } from '../src/persist/session.js';

describe('version 2 mapping', () => {
  it('ver 2 is the latest and the default', () => {
    expect(GAME_VERSIONS).toEqual([0, 1, 2]);
    expect(LATEST_VERSION).toBe(2);
    expect(versionFromSearch('')).toBe(2);
    expect(versionFromSearch('?ver=1')).toBe(1);
  });
  it('ver 0 and 1 use the original levels, ver 2 the new generator', () => {
    expect([0, 1, 2].map(generatorVersionFor)).toEqual([0, 0, 1]);
  });
  it('each version keeps its own database', () => {
    expect(new Set([0, 1, 2].map(dbNameFor)).size).toBe(3);
    expect(dbNameFor(1)).toBe('haubau-poster-game-v1');
  });
});
