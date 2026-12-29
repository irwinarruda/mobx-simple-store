import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { GateReport } from "./gate.ts";
import { renderReport } from "./quality-report.ts";

const Usage =
  "Usage: write-report.ts <report file> <gates file> <gates file of main>";
const [output, gatesFile, mainFile] = process.argv.slice(2);
if (!mainFile) {
  throw new Error(Usage);
}

// A gate that crashed, or a main without results yet, leaves no file. The report says so.
function read(file: string): GateReport | undefined {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
}

writeFileSync(
  output,
  renderReport({
    commit: process.env.COMMIT ?? "",
    runUrl: process.env.RUN_URL ?? "",
    steps: JSON.parse(process.env.STEPS ?? "{}"),
    report: read(gatesFile),
    main: read(mainFile),
  })
);
