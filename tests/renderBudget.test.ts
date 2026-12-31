import { expect, it } from "vitest";
import { RenderBudget } from "../src/renderBudget";

function frames() {
  const budget = new RenderBudget();
  let now = 0;
  budget.sample(now, 2, 2);
  return { budget, run(count: number, ms: number, ratio = 2, cap = 2) {
    let result;
    for (let i = 0; i < count; i++) result = budget.sample(now += ms, ratio, cap);
    return result;
  }};
}

it("reduces only after two slow windows and recovers after four fast ones", () => {
  const { budget, run } = frames();
  expect(run(40, 50)).toBe(2);
  expect(budget.fps).toBe(20);
  expect(budget.frameMs).toBe(50);
  expect(run(40, 50)).toBe(1.75);
  expect(run(375, 16, 1.75)).toBe(1.75);
  expect(run(125, 16, 1.75)).toBe(2);
});

it("ignores background gaps and clears history on context loss", () => {
  const { budget, run } = frames();
  run(40, 50);
  run(1, 5000);
  expect(run(40, 50)).toBe(2);
  budget.reset();
  expect(budget.fps).toBe(0);
  expect(budget.frameMs).toBe(0);
  expect(run(41, 50)).toBe(2);
});

it("respects the floor, device ceiling and intervening normal windows", () => {
  const { run } = frames();
  expect(run(80, 50, 0.75)).toBe(0.75);
  expect(run(100, 20, 2, 1.5)).toBe(1.5);
  run(40, 50);
  run(100, 20);
  expect(run(40, 50)).toBe(2);
  expect(run(80, 50, 0.6, 0.6)).toBe(0.6);
});
