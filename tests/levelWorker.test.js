import { describe, it, expect } from 'vitest';
import { handleRequest, createLevelClient, languageFor } from '../src/level/levelWorkerCore.js';

describe('level worker protocol', () => {
  it('handleRequest passes (seed, level, opts) to the generator and echoes the id', () => {
    const calls = [];
    const gen = (seed, level, opts) => { calls.push([seed, level, opts]); return { level }; };
    const r = handleRequest({ id: 7, sessionSeed: 'abc', level: 3, orientation: 'portrait' }, gen);
    expect(r).toEqual({ id: 7, ok: true, levelData: { level: 3 } });
    expect(calls[0][0]).toBe('abc');
    expect(calls[0][2]).toEqual({ orientation: 'portrait', lang: 'en', version: 0 });
  });
  it('language is deterministic per (seed, level) and English while onboarding', () => {
    expect(languageFor('s1', 4)).toBe(languageFor('s1', 4));
    for (let l = 0; l < 5; l++) expect(languageFor('s2', l)).toBe('en');
  });
  it('errors become {ok:false,error}', () => {
    const r = handleRequest({ id: 1, sessionSeed: 'x', level: 0 }, () => { throw new Error('boom'); });
    expect(r).toEqual({ id: 1, ok: false, error: 'boom' });
  });
  it('client resolves, rejects, and coalesces identical in-flight requests', async () => {
    const sent = [];
    const worker = { postMessage: (m) => sent.push(m), onmessage: null };
    const client = createLevelClient(worker);
    const req = { sessionSeed: 's', level: 2, orientation: 'landscape' };
    const a = client.generate(req), b = client.generate(req);
    expect(a).toBe(b);
    expect(sent).toHaveLength(1);
    worker.onmessage({ data: handleRequest(sent[0], (s, l) => ({ level: l })) });
    expect(await a).toEqual({ level: 2 });
    const c = client.generate({ ...req, level: 3 });
    worker.onmessage({ data: { id: sent[1].id, ok: false, error: 'nope' } });
    await expect(c).rejects.toThrow('nope');
    expect(client.pendingCount()).toBe(0);
  });
});
