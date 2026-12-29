import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Budgets } from "./budgets.ts";
import { judge, renderText } from "./gate.ts";
import { measureLibrary } from "./measure-library.ts";
import { measureSource } from "./measure-source.ts";

const Root = path.join(import.meta.dirname, "../..");
const Library = path.join(Root, "packages/mobx-simple-store");
const ReportFolder = path.join(Root, "quality-report");

const gates = judge(Budgets, [
  ...(await measureLibrary(Library)),
  ...measureSource(Library),
]);
mkdirSync(ReportFolder, { recursive: true });
writeFileSync(
  path.join(ReportFolder, "gates.json"),
  `${JSON.stringify({ gates }, null, 2)}\n`
);
console.log(renderText(gates));
process.exitCode = gates.every(({ isPassing }) => isPassing) ? 0 : 1;
