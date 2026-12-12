// @ts-check
// Small pure DSP helpers shared by the offline instrument renderers (Float32Array in, Float32Array out).

export const TAU = Math.PI * 2;

/** RBJ biquad, processed in place. type: 'lp' | 'hp' | 'bp'. */
export function biquad(buf, sr, type, freq, q = 0.707) {
  const w0 = TAU * Math.min(freq, sr * 0.45) / sr;
  const cos = Math.cos(w0), alpha = Math.sin(w0) / (2 * q);
  let b0, b1, b2;
  if (type === 'lp') { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; }
  else if (type === 'hp') { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; }
  else { b0 = alpha; b1 = 0; b2 = -alpha; }
  const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    buf[i] = y;
  }
  return buf;
}

/** White noise in [-1, 1). rng is anything with next(). */
export function noise(n, rng) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rng.next() * 2 - 1;
  return out;
}

/** Scale so the absolute peak equals peakTarget (default 0.85: never near full scale). */
export function normalise(buf, peakTarget = 0.85) {
  let peak = 0;
  for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
  if (peak > 0) for (let i = 0; i < buf.length; i++) buf[i] *= peakTarget / peak;
  return buf;
}

/** Raised-cosine fade in/out so no sample starts or ends with a step (no clicks). */
export function fadeEdges(buf, sr, inMs = 3, outMs = 40) {
  const a = Math.min(buf.length >> 1, Math.floor(sr * inMs / 1000));
  const b = Math.min(buf.length >> 1, Math.floor(sr * outMs / 1000));
  for (let i = 0; i < a; i++) buf[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / a);
  for (let i = 0; i < b; i++) buf[buf.length - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / b);
  return buf;
}

/** One-pole low-pass in place. */
export function onePole(buf, sr, hz) {
  const a = 1 - Math.exp(-TAU * hz / sr);
  let y = 0;
  for (let i = 0; i < buf.length; i++) { y += a * (buf[i] - y); buf[i] = y; }
  return buf;
}

export const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Synthesised stereo room impulse response: darkening noise tail plus a few early reflections. */
export function renderImpulseResponse(sr, rng, seconds = 2.0) {
  const n = Math.floor(sr * seconds);
  return [0, 1].map(() => {
    const out = noise(n, rng);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const a = 0.55 * Math.exp(-t / 0.8) + 0.06;
      y += a * (out[i] - y);
      out[i] = y * Math.exp(-t / (seconds * 0.3));
    }
    for (const [d, g] of [[0.011, 0.5], [0.019, 0.4], [0.029, 0.3], [0.043, 0.2]]) {
      const k = Math.floor(d * sr * (1 + rng.next() * 0.1));
      if (k < n) out[k] += g * (rng.next() < 0.5 ? 1 : -1);
    }
    return normalise(out, 0.5);
  });
}
