// Line length hints at time without being to scale: a long job looks longer, never far longer.
const LONGEST = 240 // minutes; anything above draws the same

/** 0..1 for a duration in milliseconds. */
export function feel(ms) {
  const m = Math.min(LONGEST, Math.max(0, ms / 60_000))
  return Math.log1p(m / 6) / Math.log1p(LONGEST / 6)
}

export const lengthFor = (ms, min, max) => min + (max - min) * feel(ms)
