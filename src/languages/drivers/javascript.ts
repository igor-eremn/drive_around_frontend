// The driver in JavaScript. It must decide exactly like the ones in Go and Blood, whose
// source is in experiments/go-against-blood of the main repository, so keep them in step.
const LANE_LENGTH = 120, LANE_SPEED = 13.9, HEADWAY = 1.1, COMFORTABLE = 2.4, HARDEST = 7;
const NONE = 0xffffffff;
const AXIS_STEPS = 150, GREEN_STEPS = 120;

const LENGTH = [4.4, 4.7, 5.2, 6.8, 3.9, 5.4, 4.3, 4.5, 2.2, 11];
const ACCEL = [2.4, 2.1, 1.9, 1.4, 2.3, 2, 3.4, 2.4, 3.2, 1.2];
const PACE = [1, 0.97, 0.95, 0.86, 0.98, 0.96, 1.1, 1.04, 1.05, 0.85];
const TURN_SPEED = [13.9, 7, 5];

// A car is 48 bytes: two numbers of 8 bytes (s, v), then whole numbers of 4 bytes.
const S = 0, V = 1, CAR_F64 = 6;
const KIND = 4, TURN = 5, LANE = 6, NEXT = 7, AHEAD = 8, CAR_U32 = 12;

function follow(accel: number, v: number, wanted: number, gap: number, aheadSpeed: number, stand: number) {
  const keep = stand + Math.max(0, v * HEADWAY + (v * (v - aheadSpeed)) / (2 * Math.sqrt(accel * COMFORTABLE)));
  const pull = keep / Math.max(gap, 0.1);
  const ratio = v / wanted;
  const square = ratio * ratio;
  return accel * (1 - square * square - pull * pull);
}

function mayGo(lane: number, v: number, left: number, step: number) {
  const node = lane >>> 2, heading = lane & 3;
  const time = (step + node * 37) % (2 * AXIS_STEPS);
  if ((time < AXIS_STEPS ? 0 : 1) !== (heading & 1)) return false;
  return time % AXIS_STEPS < GREEN_STEPS || (v * v) / (2 * COMFORTABLE) > left - 1;
}

export function think(numbers: Float64Array, whole: Uint32Array, lanes: Uint32Array, acc: Float64Array, from: number, count: number, step: number) {
  for (let id = from; id < from + count; id++) {
    const f = id * CAR_F64, u = id * CAR_U32;
    const s = numbers[f + S], v = numbers[f + V], kind = whole[u + KIND];
    const accel = ACCEL[kind], pace = PACE[kind];
    const left = LANE_LENGTH - s;
    const limit = TURN_SPEED[whole[u + TURN]] * pace;
    const wanted = Math.min(LANE_SPEED * pace, Math.sqrt(limit * limit + 2 * 1.7 * Math.max(0, left)));

    let gap = left - 1, speed = 0, stand = 0.6;
    const ahead = whole[u + AHEAD];
    if (ahead !== NONE) {
      gap = numbers[ahead * CAR_F64 + S] - LENGTH[whole[ahead * CAR_U32 + KIND]] - s;
      speed = numbers[ahead * CAR_F64 + V];
      stand = 2;
    } else if (mayGo(whole[u + LANE], v, left, step)) {
      gap = 1e9;
      stand = 2;
      const last = lanes[whole[u + NEXT] * 2 + 1];
      if (last !== NONE) {
        const tail = numbers[last * CAR_F64 + S] - LENGTH[whole[last * CAR_U32 + KIND]];
        if (tail > LENGTH[kind] + 2) {
          gap = left + tail;
          speed = numbers[last * CAR_F64 + V];
        } else {
          gap = left - 1; // no room behind the junction
          stand = 0.6;
        }
      }
    }
    acc[id] = Math.max(-HARDEST, follow(accel, v, wanted, gap, speed, stand));
  }
}
