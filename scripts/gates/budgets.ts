import { type Budget, Unit } from "./gate.ts";

const FirstBaseline = "1.7.0";
const measuredAt = FirstBaseline;
const Never = { unit: Unit.count, baseline: 0, headroom: 0, measuredAt };

export const Budgets: Budget[] = [
  {
    id: "library-size",
    name: "Bundle size, gzipped",
    unit: Unit.bytes,
    baseline: 3_585,
    measuredAt,
    headroom: 0.1,
    protects: "being tiny, one of the main reasons to choose this library.",
    investigate:
      "run `pnpm build` and read packages/mobx-simple-store/dist/index.js. Look for code that repeats, or that only few stores need.",
  },
  {
    id: "app-size",
    name: "Bundle size with the MobX it needs, gzipped",
    unit: Unit.bytes,
    baseline: 15_124,
    measuredAt,
    headroom: 0.05,
    protects:
      "what an app really downloads. Importing one more thing from MobX can add more than the library itself, and does not show in its own size.",
    investigate: 'look for a new name in the `from "mobx"` imports of src.',
  },
  {
    ...Never,
    id: "extra-packages",
    name: "Packages needed besides MobX",
    protects: "the promise of the README: no dependencies besides MobX.",
    investigate:
      "remove it from dependencies and peerDependencies in packages/mobx-simple-store/package.json.",
  },
  {
    id: "order-memory",
    name: "Memory of 1,000 orders",
    unit: Unit.bytes,
    baseline: 6_230_000,
    measuredAt,
    headroom: 0.05,
    protects:
      "stores with a lot of data. An order has plain values, nested models and lists, so what any of them costs shows here.",
    investigate:
      "look at what the class in createStoreClass.ts and `create` in MSSArray.ts make for each model: a closure, an object or one more observable.",
  },
  {
    id: "refresh-redraws",
    name: "Rows drawn again when 100 of 10,000 change",
    unit: Unit.count,
    baseline: 10_000,
    measuredAt,
    headroom: 0,
    protects:
      "the screen after a refresh. Every row is drawn again today, and MST draws 100, so lower this baseline when it improves.",
    investigate:
      "a row counts when it became a new object or its price ran again. See `countRedraws` in packages/benchmark/src/worker.ts.",
  },
  {
    id: "type-work",
    name: "TypeScript work for 100 models",
    unit: Unit.count,
    baseline: 70_393,
    measuredAt,
    headroom: 0.05,
    protects:
      "how fast the editor answers in an app with many models. It counts type instantiations, which do not change with the machine.",
    investigate:
      "look at src/utils-types, and run `tsc --generateTrace` on packages/benchmark/dist/mss.types.ts.",
  },
  {
    id: "source-lines",
    name: "Lines of code",
    unit: Unit.count,
    baseline: 890,
    measuredAt,
    headroom: 0.1,
    protects:
      "a source that fits in one sitting. Comments and empty lines do not count.",
    investigate: "look for what the change makes unnecessary, and delete it.",
  },
  {
    id: "source-decisions",
    name: "Decisions in the code",
    unit: Unit.count,
    baseline: 114,
    measuredAt,
    headroom: 0.1,
    protects:
      "against complexity. Every `if`, loop, `&&` or conditional type is one more path to understand and test.",
    investigate:
      "look for special cases that a simpler rule would cover. The files with the most are below.",
  },
  {
    id: "function-decisions",
    name: "Decisions in the most complex function",
    unit: Unit.count,
    baseline: 6,
    measuredAt,
    headroom: 0,
    protects: "against one function that does everything.",
    investigate: "split it where it does more than one thing.",
  },
  {
    id: "import-cycles",
    name: "Files that import each other in a circle",
    unit: Unit.count,
    baseline: 3,
    measuredAt,
    headroom: 0,
    protects:
      "the order in which files load. Models, lists and optionals already need each other, so this only stops new ones.",
    investigate:
      "move what both files need to a third one, or use `import type` when only the type is needed.",
  },
  {
    id: "untested-code",
    name: "Branches and statements no test runs",
    unit: Unit.count,
    baseline: 3,
    measuredAt,
    headroom: 0,
    protects: "against new code without a test.",
    investigate:
      "run `pnpm test`, open packages/mobx-simple-store/coverage/lcov-report/index.html and test what is marked.",
  },
];
