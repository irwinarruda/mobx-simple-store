import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { Entries, getSize } from "../../packages/benchmark/src/size.ts";
import { measureTypes } from "../../packages/benchmark/src/typecheck.ts";
import {
  BuildFolder,
  buildWorkers,
  runJob,
} from "../../packages/benchmark/src/workers.ts";
import type { Measurement } from "./gate.ts";

type Counts = { total: number; covered: number };
type Coverage = Record<string, { branches: Counts }>;

// The same measures as the benchmark, only for this library and only the ones that do
// not depend on how fast the machine is
export async function measureLibrary(folder: string): Promise<Measurement[]> {
  const { typical, all } = Entries["mobx-simple-store"];
  const library = await getSize(all, ["mobx"]);
  const withMobx = await getSize(typical, []);
  await buildWorkers(["mss"]);
  const job = { library: "mss", mode: "production" } as const;
  const memory = await runJob({ ...job, task: "memory", name: "rows1000" });
  const redraws = await runJob({ ...job, task: "redraws", name: "" });
  const { mss } = measureTypes(BuildFolder, ["mss"], 1);
  return [
    { id: "library-size", measured: library.gzip },
    { id: "app-size", measured: withMobx.gzip },
    { id: "row-memory", measured: memory.read },
    { id: "refresh-redraws", measured: redraws },
    { id: "type-work", measured: mss.instantiations },
    measurePackages(folder),
    measureCoverage(folder),
  ];
}

function measurePackages(folder: string): Measurement {
  const { dependencies = {}, peerDependencies = {} } = JSON.parse(
    readFileSync(path.join(folder, "package.json"), "utf8")
  );
  const names = Object.keys({ ...dependencies, ...peerDependencies });
  const extra = names.filter((name) => name !== "mobx");
  return { id: "extra-packages", measured: extra.length, details: extra };
}

function measureCoverage(folder: string): Measurement {
  const file = path.join(folder, "coverage/coverage-summary.json");
  if (!existsSync(file)) {
    throw new Error("Run `pnpm test` first: it writes the test coverage");
  }
  const { total, ...files } = JSON.parse(
    readFileSync(file, "utf8")
  ) as Coverage;
  const untested = ({ branches }: Coverage[string]) =>
    branches.total - branches.covered;
  return {
    id: "untested-branches",
    measured: untested(total),
    details: Object.entries(files)
      .filter(([, counts]) => untested(counts) > 0)
      .map(
        ([name, counts]) =>
          `${path.relative(folder, name)}: ${untested(counts)} of ${counts.branches.total}`
      ),
  };
}
