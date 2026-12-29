import { createRandom } from "./data.ts";

export function getMedian(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

const Resamples = 10_000;

// Bootstrap: draws the processes again, with repetition, many times. The middle 95% of
// the ratios it finds is the range where the real ratio should be.
export function getRatio(base: number[], other: number[]) {
  const random = createRandom(1);
  const resample = (values: number[]) =>
    getMedian(values.map(() => values[Math.floor(random() * values.length)]));
  const ratios = Array.from(
    { length: Resamples },
    () => resample(other) / resample(base)
  ).sort((a, b) => a - b);
  return {
    ratio: getMedian(other) / getMedian(base),
    low: ratios[Math.floor(Resamples * 0.025)],
    high: ratios[Math.floor(Resamples * 0.975)],
  };
}

export function shuffle<T>(values: T[], random: () => number) {
  const shuffled = values.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}
