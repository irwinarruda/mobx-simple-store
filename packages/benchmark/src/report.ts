import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  drawPanels,
  drawTimes,
  formatRatio,
  type Panel,
  type Theme,
  Themes,
  type TimeRow,
} from "./charts.ts";
import { KindMemoryCases, MemoryCases } from "./memory.ts";
import { Scenarios } from "./scenarios.ts";
import { getMedian, getRatio } from "./stats.ts";
import { type KindName, KindNames } from "./types.ts";

const Root = path.join(import.meta.dirname, "..");
const Repository = path.join(Root, "../..");
const Assets = path.join(Repository, "assets");
const Readme = path.join(Repository, "README.md");

const MinRuns = 6;

function load(name: string) {
  return JSON.parse(
    readFileSync(path.join(Root, "results", `${name}.json`), "utf8")
  );
}

const times = load("times");
const memory = load("memory");
const size = load("size");
const typeCosts = load("types");
const redraws = load("redraws");
const environment = load("environment");

function formatTime(ms: number) {
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(1)} s`;
  }
  return `${ms >= 99.5 ? Math.round(ms) : ms.toPrecision(2)} ms`;
}

function formatBytes(bytes: number) {
  if (bytes >= 1e6) {
    return `${(bytes / 1e6).toFixed(1)} MB`;
  }
  return `${(bytes / 1e3).toFixed(1)} kB`;
}

function formatCount(count: number) {
  return count.toLocaleString("en-US");
}

function compareRuns(mss: number[], mst: number[]) {
  // With fewer, any difference looks clear, because there is nothing to draw from
  if (Math.min(mss.length, mst.length) < MinRuns) {
    throw new Error(`The report needs at least ${MinRuns} runs of each task`);
  }
  const { ratio, low, high } = getRatio(mss, mst);
  return { ratio, low, high, isClear: low > 1 || high < 1 };
}

function compare(name: string, mode = "production") {
  const { mss, mst } = times[mode][name];
  return compareRuns(mss, mst);
}

function describe({ ratio, low, high, isClear }: ReturnType<typeof compare>) {
  if (!isClear) {
    return "no clear difference";
  }
  const [from, to] = ratio > 1 ? [low, high] : [1 / high, 1 / low];
  const winner = ratio > 1 ? "MSS" : "MST";
  // Close to 1× the second decimal is what tells the libraries apart
  const digits = from < 1.1 ? 2 : 1;
  const times = Math.max(ratio, 1 / ratio);
  const shown = digits === 2 ? `${times.toFixed(2)}×` : formatRatio(ratio);
  return `**${winner} ${shown}** (${from.toFixed(digits)}–${to.toFixed(digits)})`;
}

function getMemory(name: string, library: string, stage: string) {
  return getMedian(memory[name][library].map((run: any) => run[stage]));
}

function describeMemory(mss: number, mst: number) {
  if (Math.max(mss, mst) / Math.min(mss, mst) < 1.05) {
    return "about the same";
  }
  return `**${mst > mss ? "MSS" : "MST"} ${formatRatio(mst / mss)}**`;
}

function createTable(headers: string[], rows: string[][]) {
  const align = headers.map((_, i) => (i === 0 ? "---" : "---:"));
  return [headers, align, ...rows]
    .map((row) => `| ${row.join(" | ")} |`)
    .join("\n");
}

function createTimeTable() {
  return createTable(
    [
      "Time, lower is better",
      "MSS",
      "MST",
      "Faster (95% range)",
      "MobX by hand",
    ],
    Scenarios.map(({ name, label }) => {
      const { mss, mst, mobx } = times.production[name];
      return [
        label,
        formatTime(getMedian(mss)),
        formatTime(getMedian(mst)),
        describe(compare(name)),
        formatTime(getMedian(mobx)),
      ];
    })
  );
}

function createDevelopmentTable() {
  return createTable(
    ["In development mode", "MSS", "MST", "Faster (95% range)"],
    Object.entries<any>(times.development)
      .map(([name, { mss, mst }]) => ({
        scenario: Scenarios.find((item) => item.name === name)!,
        mss,
        mst,
      }))
      .sort(
        (a, b) => Scenarios.indexOf(a.scenario) - Scenarios.indexOf(b.scenario)
      )
      .map(({ scenario, mss, mst }) => [
        scenario.label,
        formatTime(getMedian(mss)),
        formatTime(getMedian(mst)),
        describe(compare(scenario.name, "development")),
      ])
  );
}

function createMemoryTable() {
  return createTable(
    [
      "Heap in use, lower is better",
      "MSS",
      "MST",
      "Smaller",
      "MST, unread",
      "MobX by hand",
    ],
    MemoryCases.map(({ name, label }) => {
      const mss = getMemory(name, "mss", "read");
      const mst = getMemory(name, "mst", "read");
      return [
        label,
        formatBytes(mss),
        formatBytes(mst),
        describeMemory(mss, mst),
        formatBytes(getMemory(name, "mst", "created")),
        formatBytes(getMemory(name, "mobx", "read")),
      ];
    })
  );
}

const KindLabels: Record<KindName, string> = {
  string: "`string`",
  number: "`number`",
  boolean: "`boolean`",
  stringOrNumber: "`stringOrNumber` (`union` in MST)",
  constant: "`constant` (`frozen` in MST)",
  frozen: "`frozen`",
  maybeNull: "`maybeNull(string)`",
  optional: "`optional(string)` (`maybe` in MST)",
  model: "`model`",
  maybeNullModel: "`maybeNull(model)`",
  composedModel: "`compose`, with a view and an action",
  arrayOfStrings: "`array(string)`",
  arrayOfModels: "`array(model)`",
};

function createKindTable() {
  const PropertyCount = 10_000;
  return createTable(
    [
      "Property type",
      "Create and read",
      "Write and read back",
      "Memory",
      "Bytes, MSS / MST",
    ],
    KindNames.map((kind) => {
      const memoryName = KindMemoryCases.find(
        ({ name }) => name === `kind:${kind}`
      )!.name;
      const mss = getMemory(memoryName, "mss", "read");
      const mst = getMemory(memoryName, "mst", "read");
      return [
        KindLabels[kind],
        describe(compare(`create:${kind}`)),
        kind === "constant"
          ? "not writable"
          : describe(compare(`write:${kind}`)),
        describeMemory(mss, mst),
        `${formatCount(Math.round(mss / PropertyCount))} / ${formatCount(Math.round(mst / PropertyCount))}`,
      ];
    })
  );
}

function createSizeTable() {
  const mss = size["mobx-simple-store"];
  const mst = size["mobx-state-tree"];
  const rows = [
    ["What a typical store imports, minified", "typical", "minified"],
    ["What a typical store imports, gzip", "typical", "gzip"],
    ["What a typical store imports, brotli", "typical", "brotli"],
    ["The whole library, gzip", "all", "gzip"],
  ];
  return createTable(
    ["Bundle size, without MobX", "MSS", "MST", "Smaller"],
    rows.map(([label, entry, format]) => [
      label,
      formatBytes(mss[entry][format]),
      formatBytes(mst[entry][format]),
      describeMemory(mss[entry][format], mst[entry][format]),
    ])
  );
}

function createTypesTable() {
  const { mss, mst } = typeCosts;
  return createTable(
    ["Type checking 100 models", "MSS", "MST", "Less work"],
    [
      [
        "Type instantiations",
        formatCount(mss.instantiations),
        formatCount(mst.instantiations),
        `${((mst.instantiations / mss.instantiations - 1) * 100).toFixed(0)}% apart`,
      ],
      [
        "Time in the checker",
        `${getMedian(mss.checkTimes).toFixed(2)} s`,
        `${getMedian(mst.checkTimes).toFixed(2)} s`,
        describe(compareRuns(mss.checkTimes, mst.checkTimes)),
      ],
    ]
  );
}

function createSummary() {
  const results = Scenarios.map(({ name }) => compare(name));
  const clear = results.filter(({ isClear }) => isClear);
  const mss = clear.filter(({ ratio }) => ratio > 1).length;
  const unclear = results.length - clear.length;
  const rest =
    unclear > 0
      ? ` In ${unclear} there is no clear difference between them.`
      : "";
  return `Of ${results.length} tasks, MSS is faster in **${mss}** and MST in **${clear.length - mss}**.${rest}`;
}

function createEnvironment() {
  const { versions } = environment;
  return `Measured on ${environment.date} with mobx-simple-store ${versions["mobx-simple-store"]}, mobx-state-tree ${versions["mobx-state-tree"]}, MobX ${versions.mobx}, TypeScript ${versions.typescript} and Node ${environment.node.slice(1)}, on a ${environment.cores}-core ${environment.cpu} (${environment.platform}).`;
}

const panels: Panel[] = [
  {
    title: "Bundle size",
    detail: "What a typical store imports, gzip, without MobX",
    mss: size["mobx-simple-store"].typical.gzip,
    mst: size["mobx-state-tree"].typical.gzip,
    format: formatBytes,
  },
  {
    title: "Memory",
    detail: "10,000 rows, after they are read",
    mss: getMemory("rows10000", "mss", "read"),
    mst: getMemory("rows10000", "mst", "read"),
    format: formatBytes,
  },
  {
    title: "Create",
    detail: "10,000 rows from JSON, and read them",
    mss: getMedian(times.production.createRows10000.mss),
    mst: getMedian(times.production.createRows10000.mst),
    format: formatTime,
  },
  {
    title: "Redraws after a refresh",
    detail: "10,000 rows from a server, 100 of them changed",
    mss: redraws.mss,
    mst: redraws.mst,
    format: formatCount,
  },
];

const timeRows: TimeRow[] = Scenarios.map(({ name, label, group }) => {
  const { mss, mst } = times.production[name];
  const { ratio, isClear } = compare(name);
  const winner = ratio > 1 ? "MSS" : "MST";
  return {
    label,
    group,
    mss: getMedian(mss),
    mst: getMedian(mst),
    result: isClear ? `${winner} ${formatRatio(ratio)}` : "about the same",
  };
});

const charts: Record<string, (theme: Theme) => string> = {
  overview: (theme) =>
    drawPanels(
      "mobx-simple-store and mobx-state-tree at a glance",
      panels,
      theme
    ),
  speed: (theme) =>
    drawTimes(
      "The time of each task in both libraries",
      timeRows,
      formatTime,
      theme
    ),
};

const sections: Record<string, string> = {
  summary: createSummary(),
  time: createTimeTable(),
  development: createDevelopmentTable(),
  memory: createMemoryTable(),
  kinds: createKindTable(),
  size: createSizeTable(),
  types: createTypesTable(),
  environment: createEnvironment(),
};

mkdirSync(Assets, { recursive: true });
for (const [name, draw] of Object.entries(charts)) {
  for (const [themeName, theme] of Object.entries(Themes)) {
    writeFileSync(
      path.join(Assets, `benchmark-${name}-${themeName}.svg`),
      draw(theme)
    );
  }
}

let readme = readFileSync(Readme, "utf8");
for (const [name, content] of Object.entries(sections)) {
  const block = new RegExp(
    `(<!-- benchmark:${name} -->\\n)[\\s\\S]*?(<!-- /benchmark:${name} -->)`
  );
  if (!block.test(readme)) {
    throw new Error(`README.md has no place for benchmark:${name}`);
  }
  readme = readme.replace(
    block,
    (_, start, end) => `${start}\n${content}\n\n${end}`
  );
}
writeFileSync(Readme, readme);
