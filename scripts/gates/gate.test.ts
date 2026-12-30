import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Budgets } from "./budgets.ts";
import {
  type Budget,
  changeOf,
  explainFailure,
  judge,
  limitOf,
  renderText,
  Unit,
} from "./gate.ts";
import { Checks, type ReportInput, renderReport } from "./quality-report.ts";

const Size: Budget = {
  id: "size",
  name: "Size",
  unit: Unit.bytes,
  baseline: 2_000,
  measuredAt: "1.0.0",
  headroom: 0.1,
  protects: "the download.",
  investigate: "look for repeated code.",
};
const Never: Budget = {
  ...Size,
  id: "extra",
  name: "Extra",
  unit: Unit.count,
  baseline: 0,
  headroom: 0,
};

function gateAt(measured: number, budget = Size, details?: string[]) {
  return judge([budget], [{ id: budget.id, measured, details }])[0];
}

describe("a gate", () => {
  it("passes up to its limit, and fails one byte past it", () => {
    assert.equal(limitOf(Size), 2_200);
    assert.equal(gateAt(2_200).isPassing, true);
    assert.equal(gateAt(2_201).isPassing, false);
  });
  it("allows nothing when its baseline is zero", () => {
    assert.equal(gateAt(0, Never).isPassing, true);
    assert.equal(gateAt(1, Never).isPassing, false);
  });
  it("cannot be skipped, forgotten or fed something that is not a number", () => {
    assert.throws(() => judge([Size], []), /size has a budget/);
    assert.throws(
      () => judge([], [{ id: "other", measured: 1 }]),
      /other was measured but has no budget/
    );
    assert.throws(() => gateAt(Number.NaN), /size measured NaN/);
  });
  it("explains a failure with the numbers, the reason and how to accept it", () => {
    assert.deepEqual(explainFailure(gateAt(2_500)), [
      "measured 2.50 kB, limit 2.20 kB (2500 bytes, limit 2200 bytes)",
      "baseline 2.00 kB at 1.0.0, +25.0%",
      "Protects: the download.",
      "Investigate: look for repeated code.",
      "If you meant to: in scripts/gates/budgets.ts, give size the baseline 2500, and say why in the pull request.",
    ]);
  });
  it("offers no new baseline for what is never allowed, and names what it found", () => {
    const text = explainFailure(gateAt(1, Never, ["react"])).join("\n");
    assert.doesNotMatch(text, /If you meant to/);
    assert.match(text, /- react/);
  });
  it("compares in both directions, and from zero", () => {
    assert.equal(changeOf(100, 100), "same");
    assert.equal(changeOf(100_001, 100_000), "same");
    assert.equal(changeOf(90, 100), "-10.0%");
    assert.equal(changeOf(110, 100), "+10.0%");
    assert.equal(changeOf(2, 0), "+2");
  });
  it("prints a line for each gate and a summary", () => {
    const text = renderText([gateAt(2_000), gateAt(1, Never)]);
    assert.match(text, /pass {2}Size {3}2.00 kB of 2.20 kB, same/);
    assert.match(text, /FAIL {2}Extra {2}1 of 0, \+1/);
    assert.match(text, /1 of 2 gates failed/);
  });
});

describe("the budgets", () => {
  it("have an id and a name of their own", () => {
    for (const key of ["id", "name"] as const) {
      assert.equal(
        new Set(Budgets.map((budget) => budget[key])).size,
        Budgets.length
      );
    }
  });
});

describe("the report", () => {
  const steps = Object.fromEntries(
    Object.keys(Checks).map((id) => [id, { outcome: "success" }])
  );
  const input: ReportInput = {
    commit: "abcdef123",
    runUrl: "https://example.com",
    steps,
    report: { gates: [gateAt(2_100)] },
    main: { gates: [gateAt(2_000)] },
  };

  it("shows what the pull request changed since main", () => {
    const text = renderReport(input);
    assert.match(text, /all good/);
    assert.match(
      text,
      /\| ✅ \| Size \| 2\.10 kB \| 2\.00 kB \| \+5\.0% \| 2\.20 kB \|/
    );
  });
  it("works before main has any result", () => {
    const text = renderReport({ ...input, main: undefined });
    assert.match(text, /all good/);
    assert.match(text, /\| 2\.10 kB \| – \| – \|/);
  });
  it("is not good when a gate or a check fails, or when something is missing", () => {
    for (const bad of [
      { report: { gates: [gateAt(3_000)] } },
      { report: undefined },
      { steps: { ...steps, lint: { outcome: "failure" } } },
      { steps: {} },
    ]) {
      assert.match(renderReport({ ...input, ...bad }), /needs attention/);
    }
  });
});
