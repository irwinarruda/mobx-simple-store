export const Unit = {
  bytes: "bytes",
  count: "count",
} as const;
export type Unit = (typeof Unit)[keyof typeof Unit];

export type Budget = {
  id: string;
  name: string;
  unit: Unit;
  baseline: number;
  measuredAt: string;
  headroom: number;
  protects: string;
  investigate: string;
};

export type Measurement = { id: string; measured: number; details?: string[] };

export type GateResult = Budget & {
  measured: number;
  limit: number;
  isPassing: boolean;
  details: string[];
};

export type GateReport = { gates: GateResult[] };

const BudgetsFile = "scripts/gates/budgets.ts";
const MaximumDetails = 20;

export function limitOf({ baseline, headroom }: Budget) {
  return Math.floor(baseline * (1 + headroom));
}

export function judge(
  budgets: Budget[],
  measurements: Measurement[]
): GateResult[] {
  const unknown = measurements.find(
    ({ id }) => !budgets.some((budget) => budget.id === id)
  );
  if (unknown) {
    throw new Error(
      `${unknown.id} was measured but has no budget in ${BudgetsFile}`
    );
  }
  return budgets.map((budget) => {
    const measurement = measurements.find(({ id }) => id === budget.id);
    if (!measurement) {
      throw new Error(
        `${budget.id} has a budget in ${BudgetsFile} but was not measured`
      );
    }
    const { measured, details = [] } = measurement;
    if (!Number.isFinite(measured) || measured < 0) {
      throw new Error(`${budget.id} measured ${measured}`);
    }
    const limit = limitOf(budget);
    return {
      ...budget,
      measured,
      limit,
      isPassing: measured <= limit,
      details,
    };
  });
}

export function formatAmount(value: number, unit: Unit) {
  if (unit === Unit.count) {
    return value.toLocaleString("en-US");
  }
  return Math.abs(value) < 1_000_000
    ? `${(value / 1_000).toFixed(2)} kB`
    : `${(value / 1_000_000).toFixed(2)} MB`;
}

export function changeOf(measured: number, before: number) {
  if (measured === before) {
    return "same";
  }
  const sign = measured > before ? "+" : "-";
  if (before === 0) {
    return `${sign}${Math.abs(measured)}`;
  }
  const percent = ((Math.abs(measured - before) / before) * 100).toFixed(1);
  return percent === "0.0" ? "same" : `${sign}${percent}%`;
}

export function explainFailure(gate: GateResult) {
  const { baseline, details, headroom, id, limit, measured, unit } = gate;
  const exact =
    unit === Unit.bytes ? ` (${measured} bytes, limit ${limit} bytes)` : "";
  const isRule = baseline === 0 && headroom === 0;
  return [
    `measured ${formatAmount(measured, unit)}, limit ${formatAmount(limit, unit)}${exact}`,
    `baseline ${formatAmount(baseline, unit)} at ${gate.measuredAt}, ${changeOf(measured, baseline)}`,
    `Protects: ${gate.protects}`,
    `Investigate: ${gate.investigate}`,
    ...(isRule
      ? []
      : [
          `If you meant to: in ${BudgetsFile}, give ${id} the baseline ${measured}, and say why in the pull request.`,
        ]),
    ...details.slice(0, MaximumDetails).map((detail) => `- ${detail}`),
    ...(details.length > MaximumDetails
      ? [`- and ${details.length - MaximumDetails} more`]
      : []),
  ];
}

export function renderText(gates: GateResult[]) {
  const width = Math.max(...gates.map(({ name }) => name.length));
  const lines = gates.flatMap((gate) => {
    const { baseline, isPassing, limit, measured, name, unit } = gate;
    const line = `${isPassing ? "pass" : "FAIL"}  ${name.padEnd(width)}  ${formatAmount(measured, unit)} of ${formatAmount(limit, unit)}, ${changeOf(measured, baseline)}`;
    return isPassing
      ? [line]
      : [line, ...explainFailure(gate).map((detail) => `      ${detail}`)];
  });
  const failed = gates.filter(({ isPassing }) => !isPassing).length;
  const summary =
    failed === 0
      ? `All ${gates.length} gates passed.`
      : `${failed} of ${gates.length} gates failed.`;
  return [...lines, "", summary].join("\n");
}
