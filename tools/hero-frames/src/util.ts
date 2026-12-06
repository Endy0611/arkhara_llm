// Pure helpers. Nothing in here may read the clock or Math.random: the scene must be a pure function of progress.

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** smootherstep on [0,1] */
export const smooth = (t: number) => {
  t = clamp(t);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** eased 0..1 ramp of p between a and b */
export const ramp = (p: number, a: number, b: number) => smooth((p - a) / (b - a));

/** linear 0..1 ramp of p between a and b */
export const lin = (p: number, a: number, b: number) => clamp((p - a) / (b - a));

/** overshooting ease-out for small "pop" moments */
export const easeOutBack = (t: number) => {
  t = clamp(t);
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** C1-continuous track through [time, value] keys (cubic Hermite, finite-difference tangents). Flat outside the keys. */
export function track(keys: [number, number][]): (t: number) => number {
  const n = keys.length;
  const m: number[] = keys.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    return (keys[i + 1][1] - keys[i - 1][1]) / (keys[i + 1][0] - keys[i - 1][0]);
  });
  return (t: number) => {
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (i < n - 2 && t > keys[i + 1][0]) i++;
    const [t0, v0] = keys[i];
    const [t1, v1] = keys[i + 1];
    const h = t1 - t0;
    const s = (t - t0) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * v0 +
      (s3 - 2 * s2 + s) * h * m[i] +
      (-2 * s3 + 3 * s2) * v1 +
      (s3 - s2) * h * m[i + 1]
    );
  };
}