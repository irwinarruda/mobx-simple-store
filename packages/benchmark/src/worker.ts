import { autorun } from "mobx";
import { createRows } from "./data.ts";
import { KindMemoryCases, MemoryCases, measureMemory } from "./memory.ts";
import { readRows } from "./read.ts";
import type { Scenario } from "./scenarios.ts";
import { createRefreshedRows, KindScenarios, Scenarios } from "./scenarios.ts";
import type { Library } from "./types.ts";

const WarmupTime = 250;
const WarmupSamples = 3;
const MeasureTime = 400;
const MeasureSamples = 5;
const SlowTime = 1_500;
const MaxSamples = 60;

async function measureTime(scenario: Scenario, library: Library) {
  let context = await scenario.setup(library);
  let sample = 0;

  async function takeSample() {
    if (scenario.isFresh && sample > 0) {
      context = undefined;
      context = await scenario.setup(library);
    }
    scenario.before?.(context, sample);
    sample++;
    globalThis.gc!();
    const start = performance.now();
    const output = scenario.run(context, library);
    if (output instanceof Promise) {
      await output;
    }
    return performance.now() - start;
  }

  async function takeSamples(minSamples: number, minTime: number) {
    const samples: number[] = [];
    let total = 0;
    while (
      total < SlowTime &&
      samples.length < MaxSamples &&
      (samples.length < minSamples || total < minTime)
    ) {
      const time = await takeSample();
      samples.push(time);
      total += time;
    }
    return samples;
  }

  await takeSamples(WarmupSamples, WarmupTime);
  return takeSamples(MeasureSamples, MeasureTime);
}

// The final state after two samples, to prove that every library did the same work
async function getResult(scenario: Scenario, library: Library) {
  let context = await scenario.setup(library);
  for (let sample = 0; sample < 2; sample++) {
    if (scenario.isFresh && sample > 0) {
      context = await scenario.setup(library);
    }
    scenario.before?.(context, sample);
    await scenario.run(context, library);
  }
  return scenario.result(context, library);
}

// How many list items a UI has to draw again after a refresh: the ones that became
// another object, and the ones that are the same object with a new value.
function countRedraws(library: Library) {
  const store = library.createRowStore(createRows(10_000));
  readRows(store);
  const before = store.rows.slice();
  let changes = 0;
  for (const row of before) {
    autorun(() => {
      row.price;
      changes++;
    });
  }
  changes = 0;
  store.load(createRefreshedRows(0));
  const replaced = store.rows.filter((row, i) => row !== before[i]).length;
  return replaced + changes;
}

export async function work(library: Library) {
  const [task, name] = process.argv.slice(2);
  const scenario = [...Scenarios, ...KindScenarios].find(
    (item) => item.name === name
  );
  const memoryCase = [...MemoryCases, ...KindMemoryCases].find(
    (item) => item.name === name
  );
  let output: unknown;
  if (task === "time") {
    output = await measureTime(scenario!, library);
  } else if (task === "result") {
    output = await getResult(scenario!, library);
  } else if (task === "memory") {
    output = await measureMemory(memoryCase!, library);
  } else if (task === "redraws") {
    output = countRedraws(library);
  }
  process.stdout.write(JSON.stringify(output));
}
