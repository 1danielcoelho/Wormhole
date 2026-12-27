// Small vector helpers. Vectors are plain arrays of three numbers.

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a, b, scale = 1) => [a[0] + scale * b[0], a[1] + scale * b[1], a[2] + scale * b[2]];
export const scale = (a, by) => [a[0] * by, a[1] * by, a[2] * by];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a) => scale(a, 1 / length(a));
/** What is left of `a` without its part along the unit vector `n`. */
export const without = (a, n) => add(a, n, -dot(a, n));
