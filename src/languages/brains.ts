import "./drivers/wasm_exec.js";
import { think as thinkInJavaScript } from "./drivers/javascript.ts";

export const CAR = 48, LANE = 8, ACC = 8; // bytes

/** One language: where it keeps its copy of the city, and its decisions for some of the cars. */
export type Brain = {
  memory: { buffer: ArrayBuffer };
  cars: number;
  lanes: number;
  acc: number;
  think: (from: number, count: number, step: number) => void;
};

type Numbers = Record<string, (...args: number[]) => number>;
declare const Go: new () => { importObject: WebAssembly.Imports; run: (instance: WebAssembly.Instance) => void };

/** A program in Blood, with room for a city. */
export async function bloodCity(program: BufferSource, cars: number, lanes: number) {
  const { instance } = await WebAssembly.instantiate(program, {});
  const call = instance.exports as unknown as Numbers;
  call.__wasm_call_ctors();
  const room = (bytes: number) => {
    const at = call.blood_alloc(bytes, 16) >>> 0;
    if (at === 0) throw new Error("not enough memory for the city");
    return at;
  };
  const memory = instance.exports.memory as unknown as { buffer: ArrayBuffer };
  return { call, room, memory, cars: room(cars * CAR), lanes: room(lanes * LANE), acc: room(cars * ACC) };
}

export async function bloodBrain(program: BufferSource, cars: number, lanes: number): Promise<Brain> {
  const { call, ...at } = await bloodCity(program, cars, lanes);
  return { ...at, think: (from, count, step) => call.think(at.cars, cars, at.lanes, lanes, at.acc, cars, from, count, step) };
}

export async function goBrain(program: BufferSource, cars: number, lanes: number): Promise<Brain> {
  const go = new Go(); // from wasm_exec.js
  const { instance } = await WebAssembly.instantiate(program, go.importObject);
  go.run(instance);
  const call = instance.exports as unknown as Numbers;
  call.prepare(cars, lanes);
  return {
    memory: instance.exports.mem as unknown as { buffer: ArrayBuffer },
    cars: call.cars_at() >>> 0,
    lanes: call.lanes_at() >>> 0,
    acc: call.acc_at() >>> 0,
    think: call.think,
  };
}

export function javaScriptBrain(cars: number, lanes: number): Brain {
  const buffer = new ArrayBuffer(cars * (CAR + ACC) + lanes * LANE);
  const at = { cars: 0, acc: cars * CAR, lanes: cars * (CAR + ACC) };
  const numbers = new Float64Array(buffer, at.cars, cars * 6);
  const whole = new Uint32Array(buffer, at.cars, cars * 12);
  const lane = new Uint32Array(buffer, at.lanes, lanes * 2);
  const acc = new Float64Array(buffer, at.acc, cars);
  return { memory: { buffer }, ...at, think: (from, count, step) => thinkInJavaScript(numbers, whole, lane, acc, from, count, step) };
}
