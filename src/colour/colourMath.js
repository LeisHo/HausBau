// @ts-check
// Pure colour-space maths. sRGB (IEC 61966-2-1) with D65 white; XYZ scaled so Y(white) = 1.

/** @typedef {[number, number, number]} Triple */

/** D65 reference white (2° observer), Y = 1. */
export const D65 = /** @type {Triple} */ ([0.95047, 1.0, 1.08883]);

/**
 * @param {string} hex "#RRGGBB" or "RRGGBB" (also accepts 3-digit shorthand)
 * @returns {Triple} 0-255 ints
 */
export function hexToRgb(hex) {
  let h = String(hex).trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new Error(`Invalid hex colour: ${hex}`);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/**
 * @param {number[]} rgb 0-255 (rounded and clamped)
 * @returns {string} "#RRGGBB" upper case
 */
export function rgbToHex(rgb) {
  return '#' + rgb.slice(0, 3).map((v) => clampByte(v).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** @param {number} v */
export function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * sRGB companding inverse.
 * @param {number} c channel 0-1
 */
export function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** @param {number} c linear channel 0-1 */
export function linearToSrgb(c) {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
}

/**
 * @param {number[]} rgb 0-255
 * @returns {Triple} XYZ, Y in 0-1
 */
export function rgbToXyz(rgb) {
  const [r, g, b] = rgb.map((v) => srgbToLinear(v / 255));
  return [
    0.4124564 * r + 0.3575761 * g + 0.1804375 * b,
    0.2126729 * r + 0.7151522 * g + 0.072175 * b,
    0.0193339 * r + 0.119192 * g + 0.9503041 * b,
  ];
}

/**
 * @param {number[]} xyz Y in 0-1
 * @returns {Triple} 0-255 floats, unclamped
 */
export function xyzToRgbFloat(xyz) {
  const [x, y, z] = xyz;
  const lin = [
    3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
    -0.969266 * x + 1.8760108 * y + 0.041556 * z,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
  ];
  return /** @type {Triple} */ (lin.map((c) => linearToSrgb(Math.max(0, Math.min(1, c))) * 255));
}

const LAB_E = 216 / 24389;
const LAB_K = 24389 / 27;

/**
 * @param {number[]} xyz
 * @returns {Triple} CIELAB (D65)
 */
export function xyzToLab(xyz) {
  const f = (t) => (t > LAB_E ? Math.cbrt(t) : (LAB_K * t + 16) / 116);
  const fx = f(xyz[0] / D65[0]);
  const fy = f(xyz[1] / D65[1]);
  const fz = f(xyz[2] / D65[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * @param {number[]} lab
 * @returns {Triple} XYZ
 */
export function labToXyz(lab) {
  const [L, a, b] = lab;
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const inv = (f) => (f ** 3 > LAB_E ? f ** 3 : (116 * f - 16) / LAB_K);
  const yr = L > LAB_K * LAB_E ? fy ** 3 : L / LAB_K;
  return [inv(fx) * D65[0], yr * D65[1], inv(fz) * D65[2]];
}

/** @param {number[]} rgb 0-255 @returns {Triple} */
export const rgbToLab = (rgb) => xyzToLab(rgbToXyz(rgb));

/**
 * CIELAB → sRGB, clamped to gamut per channel and rounded.
 * @param {number[]} lab
 * @returns {Triple}
 */
export function labToRgb(lab) {
  return /** @type {Triple} */ (xyzToRgbFloat(labToXyz(lab)).map(clampByte));
}

/** @param {number} deg */
const rad = (deg) => (deg * Math.PI) / 180;
/** @param {number} r */
const deg = (r) => (r * 180) / Math.PI;

/**
 * CIEDE2000 colour difference (Sharma, Wu & Dalal 2005), kL = kC = kH = 1.
 * @param {number[]} lab1
 * @param {number[]} lab2
 */
export function deltaE2000(lab1, lab2) {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const Cbar7 = Cbar ** 7;
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const hp = (b, ap) => {
    if (b === 0 && ap === 0) return 0;
    const h = deg(Math.atan2(b, ap));
    return h < 0 ? h + 360 : h;
  };
  const h1p = hp(b1, a1p);
  const h2p = hp(b2, a2p);

  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));

  const Lbarp = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let hbarp;
  if (C1p * C2p === 0) hbarp = h1p + h2p;
  else if (Math.abs(h1p - h2p) <= 180) hbarp = (h1p + h2p) / 2;
  else if (h1p + h2p < 360) hbarp = (h1p + h2p + 360) / 2;
  else hbarp = (h1p + h2p - 360) / 2;

  const T =
    1 -
    0.17 * Math.cos(rad(hbarp - 30)) +
    0.24 * Math.cos(rad(2 * hbarp)) +
    0.32 * Math.cos(rad(3 * hbarp + 6)) -
    0.2 * Math.cos(rad(4 * hbarp - 63));
  const dTheta = 30 * Math.exp(-(((hbarp - 275) / 25) ** 2));
  const Cbarp7 = Cbarp ** 7;
  const Rc = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lbarp - 50) ** 2) / Math.sqrt(20 + (Lbarp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbarp;
  const Sh = 1 + 0.015 * Cbarp * T;
  const Rt = -Math.sin(rad(2 * dTheta)) * Rc;

  const tL = dLp / Sl;
  const tC = dCp / Sc;
  const tH = dHp / Sh;
  return Math.sqrt(tL * tL + tC * tC + tH * tH + Rt * tC * tH);
}

/** ΔE2000 straight from two sRGB triples. */
export const deltaE2000Rgb = (rgbA, rgbB) => deltaE2000(rgbToLab(rgbA), rgbToLab(rgbB));

/**
 * @param {number[]} rgb 0-255
 * @returns {Triple} [h 0-360, s 0-100, l 0-100]
 */
export function rgbToHsl(rgb) {
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let s = 0;
  if (d !== 0) s = d / (1 - Math.abs(2 * l - 1));
  return [hueOf(r, g, b, max, d), s * 100, l * 100];
}

/**
 * @param {number[]} rgb 0-255
 * @returns {Triple} [h 0-360, s 0-100, v 0-100]
 */
export function rgbToHsv(rgb) {
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  return [hueOf(r, g, b, max, d), max === 0 ? 0 : (d / max) * 100, max * 100];
}

function hueOf(r, g, b, max, d) {
  if (d === 0) return 0;
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

/**
 * Naive device-independent RGB→CMYK (K = 1 − max(R,G,B)). Not an ICC print conversion.
 * @param {number[]} rgb 0-255
 * @returns {[number, number, number, number]} 0-100 ints
 */
export function rgbToCmyk(rgb) {
  const [r, g, b] = rgb.map((v) => v / 255);
  const k = 1 - Math.max(r, g, b);
  if (k >= 1) return [0, 0, 0, 100];
  const c = (1 - r - k) / (1 - k);
  const m = (1 - g - k) / (1 - k);
  const y = (1 - b - k) / (1 - k);
  return [c, m, y, k].map((v) => Math.round(v * 100));
}

/**
 * WCAG 2.x relative luminance (uses the 0.03928 threshold as specified by WCAG).
 * @param {number[]} rgb 0-255
 */
export function relativeLuminance(rgb) {
  const lin = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

/**
 * WCAG contrast ratio, 1..21.
 * @param {number[]} rgbA
 * @param {number[]} rgbB
 */
export function contrastRatio(rgbA, rgbB) {
  const la = relativeLuminance(rgbA);
  const lb = relativeLuminance(rgbB);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * OKLab (Björn Ottosson 2020) from sRGB.
 * @param {number[]} rgb 0-255
 * @returns {Triple}
 */
export function rgbToOklab(rgb) {
  const [r, g, b] = rgb.map((v) => srgbToLinear(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/**
 * @param {number[]} lab OKLab
 * @returns {Triple} [L 0-1, C, h 0-360]
 */
export function oklabToOklch(lab) {
  const C = Math.hypot(lab[1], lab[2]);
  let h = deg(Math.atan2(lab[2], lab[1]));
  if (h < 0) h += 360;
  return [lab[0], C, C < 1e-7 ? 0 : h];
}

/** @param {number[]} rgb @returns {Triple} */
export const rgbToOklch = (rgb) => oklabToOklch(rgbToOklab(rgb));

/**
 * CIE LCh(ab) from CIELAB.
 * @param {number[]} lab
 * @returns {Triple} [L, C, h 0-360]
 */
export function labToLch(lab) {
  const C = Math.hypot(lab[1], lab[2]);
  let h = deg(Math.atan2(lab[2], lab[1]));
  if (h < 0) h += 360;
  return [lab[0], C, C < 1e-7 ? 0 : h];
}

/**
 * Smallest absolute angular distance between two hues, degrees 0-180.
 * @param {number} h1
 * @param {number} h2
 */
export function hueDistance(h1, h2) {
  const d = Math.abs((((h1 - h2) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

/**
 * CSS/Photoshop "Difference" compositing: |a − b| per 8-bit sRGB channel.
 * @param {number[]} a
 * @param {number[]} b
 * @returns {Triple}
 */
export function differenceRgb(a, b) {
  return [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])];
}
