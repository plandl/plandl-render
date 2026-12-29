/** Eased in and out: 0 before `start`, 1 after `end`. */
export function ease(value: number, start = 0, end = 1): number {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}
