import { execFile } from "node:child_process";
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { isDeepStrictEqual, parseArgs, promisify } from "node:util";
import os from "node:os";
import path from "node:path";

import { createRandom } from "./data.ts";
import { KindMemoryCases, MemoryCases } from "./memory.ts";
import { KindScenarios, Scenarios } from "./scenarios.ts";
import { measureSizes } from "./size.ts";
import { getMedian, shuffle } from "./stats.ts";
import { measureTypes } from "./typecheck.ts";
import { LibraryNames, type ModeName, ModeNames } from "./types.ts";

const execFileAsync = promisify(execFile);
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { only: { type: "string", default: "" } },
});
const only = values.only.split(",").filter(Boolean);
const Root = path.join(import.meta.dirname, "..");
// Inside the package, so the files it generates can import the libraries
const BuildFolder = path.join(Root, "dist");
const ResultsFolder = path.join(Root, "results");
const Rounds = Number(process.env.ROUNDS ?? 8);
const DevelopmentRounds = 6;
const MemoryRounds = 2;
const DevelopmentScenarios = [
  "createRows10000",
  "bulkAction",
  "smallActions",
  "refreshRows",
];

type Times = Record<ModeName, Record<string, Record<string, number[]>>>;
type Job = { library: string; mode: ModeName; task: string; name: string };

// `--only` measures some scenarios again and keeps the results of the others
function isIncluded({ name }: { name: string }) {
  return only.length === 0 || only.includes(name);
}

// Bundled as an app would be. MobX and MST read `process.env` while they run, which is
// slow in Node and does not exist in a browser, where the bundler replaces it.
async function buildWorkers() {
  for (const library of [...LibraryNames, "plain"]) {
    for (const mode of ModeNames) {
      await build({
        stdin: {
          contents: `
            import { library } from "./libraries/${library}.ts";
            import { work } from "./worker.ts";
            await work(library);`,
          resolveDir: import.meta.dirname,
        },
        bundle: true,
        format: "esm",
        external: ["node:*"],
        target: "esnext",
        outfile: path.join(BuildFolder, `${library}.${mode}.mjs`),
        define: {
          "process.env.NODE_ENV": JSON.stringify(mode),
          "process.env": "undefined",
        },
      });
    }
  }
}

// Every measure has its own process, so one never warms up or fills the heap of another
async function runJob({ library, mode, task, name }: Job) {
  const { stdout } = await execFileAsync(
    process.execPath,
    [
      "--expose-gc",
      "--max-old-space-size=8192",
      path.join(BuildFolder, `${library}.${mode}.mjs`),
      task,
      name,
    ],
    { maxBuffer: 1024 ** 3 }
  );
  return JSON.parse(stdout);
}

async function runInParallel(jobs: Job[], onResult: (job: Job, output: any) => void) {
  const queue = jobs.slice();
  await Promise.all(
    Array.from({ length: os.availableParallelism() }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        onResult(job, await runJob(job));
      }
    })
  );
}

function save(name: string, data: unknown) {
  mkdirSync(ResultsFolder, { recursive: true });
  writeFileSync(
    path.join(ResultsFolder, `${name}.json`),
    `${JSON.stringify(data, null, 2)}\n`
  );
}

function getVersion(name: string) {
  const file = createRequire(import.meta.url)
    .resolve(name)
    .replace(new RegExp(`(.*/${name}/).*`), "$1package.json");
  return JSON.parse(readFileSync(file, "utf8")).version as string;
}

function saveEnvironment() {
  save("environment", {
    date: new Date().toISOString().slice(0, 10),
    node: process.version,
    v8: process.versions.v8,
    cpu: os.cpus()[0].model,
    cores: os.cpus().length,
    platform: `${os.platform()} ${os.arch()}`,
    versions: {
      "mobx-simple-store": getVersion("mobx-simple-store"),
      "mobx-state-tree": getVersion("mobx-state-tree"),
      mobx: getVersion("mobx"),
      typescript: getVersion("typescript"),
    },
  });
}

async function verify() {
  // The same code as the 10,000 rows, only slower
  const scenarios = [...Scenarios, ...KindScenarios].filter(
    ({ name }) => name !== "createRows100000"
  );
  const jobs = scenarios.flatMap(({ name, group }) =>
    LibraryNames.filter(
      (library) => library !== "mobx" || group !== "Property types"
    ).map((library) => ({ library, mode: "production", task: "result", name }))
  ) as Job[];
  const results: Record<string, any[]> = {};
  await runInParallel(jobs, ({ name }, output) => {
    (results[name] ??= []).push(output);
  });
  const wrong = Object.keys(results).filter(
    (name) =>
      !results[name].every((result) =>
        isDeepStrictEqual(result, results[name][0])
      )
  );
  if (wrong.length > 0) {
    throw new Error(`Libraries disagree on: ${wrong.join(", ")}`);
  }
  console.log(`${Object.keys(results).length} scenarios give the same result`);
}

// One process at a time and in a random order, so a slow moment of the machine
// does not fall on a single library
async function measureTimes() {
  const jobs: Job[] = [...Scenarios, ...KindScenarios].filter(isIncluded).flatMap(
    ({ name, group }) =>
      LibraryNames.filter(
        (library) => library !== "mobx" || group !== "Property types"
      ).map((library) => ({
        library,
        mode: "production" as const,
        task: "time",
        name,
      }))
  );
  const developmentJobs: Job[] = DevelopmentScenarios.filter((name) =>
    isIncluded({ name })
  ).flatMap((name) =>
    LibraryNames.map((library) => ({
      library,
      mode: "development" as const,
      task: "time",
      name,
    }))
  );
  const times: Times =
    only.length > 0
      ? JSON.parse(readFileSync(path.join(ResultsFolder, "times.json"), "utf8"))
      : { production: {}, development: {} };
  for (const { mode, name } of [...jobs, ...developmentJobs]) {
    delete times[mode][name];
  }
  const random = createRandom(42);
  for (let round = 0; round < Rounds; round++) {
    const roundJobs = [
      ...jobs,
      ...(round < DevelopmentRounds ? developmentJobs : []),
    ];
    for (const job of shuffle(roundJobs, random)) {
      const samples: number[] = await runJob(job);
      const scenario = (times[job.mode][job.name] ??= {});
      (scenario[job.library] ??= []).push(
        Number(getMedian(samples).toPrecision(5))
      );
    }
    save("times", times);
    // The README shows one date and one set of versions: those of the last complete run
    if (only.length === 0) {
      saveEnvironment();
    }
    console.log(`Round ${round + 1} of ${Rounds}`);
  }
}

// Heap sizes do not depend on how busy the machine is, so these can run in parallel
async function measureMemory() {
  const jobs = Array.from({ length: MemoryRounds }).flatMap((_, round) =>
    [...MemoryCases, ...KindMemoryCases].flatMap(({ name }) =>
      ["plain", ...LibraryNames]
        .filter((library) => library !== "mobx" || !name.startsWith("kind:"))
        // The largest case takes a minute and its size barely changes between runs
        .filter(() => round === 0 || name !== "rows100000")
        .map((library) => ({ library, mode: "production", task: "memory", name }))
    )
  ) as Job[];
  const memory: Record<string, Record<string, any[]>> = {};
  await runInParallel(jobs, ({ name, library }, output) => {
    ((memory[name] ??= {})[library] ??= []).push(output);
  });
  save("memory", memory);
}

async function measureRedraws() {
  const redraws: Record<string, number> = {};
  for (const library of LibraryNames) {
    redraws[library] = await runJob({
      library,
      mode: "production",
      task: "redraws",
      name: "",
    });
  }
  save("redraws", redraws);
}

const Steps: Record<string, () => unknown> = {
  verify,
  size: async () => save("size", await measureSizes()),
  types: () => save("types", measureTypes(BuildFolder)),
  redraws: measureRedraws,
  memory: measureMemory,
  time: measureTimes,
};

const steps = positionals.length > 0 ? positionals : Object.keys(Steps);
const names = [...Scenarios, ...KindScenarios].map(({ name }) => name);
const unknown = [
  ...steps.filter((step) => !(step in Steps)),
  ...only.filter((name) => !names.includes(name)),
];
if (unknown.length > 0 || !(Rounds > 0)) {
  throw new Error(`Nothing to run for: ${unknown.join(", ") || "ROUNDS"}`);
}
await buildWorkers();
for (const step of steps) {
  console.log(`Running ${step}`);
  await Steps[step]();
}
