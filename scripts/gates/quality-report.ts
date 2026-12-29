import {
  changeOf,
  explainFailure,
  formatAmount,
  type GateReport,
  type GateResult,
} from "./gate.ts";

export const ReportMarker = "<!-- mss-quality-report -->";

// The id of a step in .github/workflows/tests.yml, and its name in the report
export const Checks = {
  lint: "Lint and format",
  typecheck: "Types",
  tests: "Tests on MobX 7",
  "tests-mobx-6": "Tests on MobX 6.0.1",
  "tests-gates": "Tests of the gates",
  build: "Build",
  gates: "Quality gates",
};

export type ReportInput = {
  commit: string;
  runUrl: string;
  steps: Record<string, { outcome: string }>;
  report?: GateReport;
  main?: GateReport;
};

const Success = "success";

export function renderReport({
  commit,
  runUrl,
  steps,
  report,
  main,
}: ReportInput) {
  const gates = report?.gates ?? [];
  const failed = gates.filter(({ isPassing }) => !isPassing);
  const checks = Object.entries(Checks).map(([id, name]) => ({
    name,
    outcome: steps[id]?.outcome ?? "no result",
  }));
  const isPassing =
    gates.length > 0 &&
    failed.length === 0 &&
    checks.every(({ outcome }) => outcome === Success);
  return [
    ReportMarker,
    `## ${isPassing ? "✅ Quality report: all good" : "❌ Quality report: needs attention"}`,
    "",
    `For ${commit.slice(0, 7)}. [See the full run](${runUrl}).`,
    "",
    ...(gates.length > 0
      ? renderGates(gates, main)
      : ["❌ The gates were not measured. The run says why."]),
    ...failed.flatMap((gate) => [
      "",
      `#### ❌ ${gate.name}`,
      "",
      ...explainFailure(gate).map((line) =>
        line.startsWith("- ") ? `  ${line}` : `- ${line}`
      ),
    ]),
    "",
    checks
      .map(({ name, outcome }) =>
        outcome === Success ? `✅ ${name}` : `❌ ${name} (${outcome})`
      )
      .join(" · "),
    "",
    "<sub>Lower is better in every row. This comment is updated on every push. What each gate protects is in `scripts/gates/budgets.ts`.</sub>",
    "",
  ].join("\n");
}

function renderGates(gates: GateResult[], main?: GateReport) {
  const before = new Map(
    main?.gates.map(({ id, measured }) => [id, measured] as const)
  );
  return [
    "| | Gate | This pull request | On main | Change | Limit |",
    "| --- | --- | ---: | ---: | ---: | ---: |",
    ...gates.map(({ id, isPassing, limit, measured, name, unit }) => {
      const old = before.get(id);
      const cells = [
        isPassing ? "✅" : "❌",
        name,
        formatAmount(measured, unit),
        old === undefined ? "–" : formatAmount(old, unit),
        old === undefined ? "–" : changeOf(measured, old),
        formatAmount(limit, unit),
      ];
      return `| ${cells.join(" | ")} |`;
    }),
  ];
}
