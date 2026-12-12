// @ts-check
// Web Worker entry: generation + validation off the UI thread.
import { generateLevel } from './generator.js';
import { handleRequest } from './levelWorkerCore.js';

self.onmessage = (ev) => {
  self.postMessage(handleRequest(ev.data, generateLevel));
};
