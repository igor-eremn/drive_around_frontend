/** Average wait per trip in seconds, over the 10 runs of the fifth final test (docs/learning-lights.md). */
const RESULTS = [
  { cars: 300, timer: 39, learned: 15 },
  { cars: 1000, timer: 127, learned: 86 },
  { cars: 1500, timer: 188, learned: 140 },
  { cars: 2000, timer: 237, learned: 185 },
];

/** What the final test found, for the number of cars nearest to this one. */
export function finalTest(cars: number) {
  const near = RESULTS.reduce((a, b) => (Math.abs(b.cars - cars) < Math.abs(a.cars - cars) ? b : a));
  return `In 10 test runs with ${near.cars.toLocaleString("en")} cars, trips waited ${near.learned} s with smart lights and ${near.timer} s with a well-tuned timer.`;
}
