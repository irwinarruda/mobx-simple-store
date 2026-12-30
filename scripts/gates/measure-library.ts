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
type Coverage = Record<string, { branches: Counts; statements: Counts }>;

// The same measures as the benchmark, only for this library and only the ones that do
// not depend on how fast the machine is
export async function measureLibrary(folder: string): Promise<Measurement[]> {
  const { all } = Entries["mobx-simple-store"];
  const library = await getSize(all, ["mobx"]);
  const withMobx = await getSize(all, []);
  await buildWorkers(["mss"]);
  const job = { library: "mss", mode: "production" } as const;
  const memory = await runJob({ ...job, task: "memory", name: "orders" });
  const redraws = await runJob({ ...job, task: "redraws", name: "" });
  const { mss } = measureTypes(BuildFolder, ["mss"], 1);
  return [
    { id: "library-size", measured: library.gzip },
    { id: "app-size", measured: withMobx.gzip },
    { id: "order-memory", measured: memory.read },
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
  // A function that never runs may have no branch, so statements count too
  const untested = ({ branches, statements }: Coverage[string]) =>
    branches.total - branches.covered + (statements.total - statements.covered);
  return {
    id: "untested-code",
    measured: untested(total),
    details: Object.entries(files)
      .filter(([, counts]) => untested(counts) > 0)
      .map(
        ([name, counts]) =>
          `${path.relative(folder, name)}: ${untested(counts)}`
      ),
  };
}
