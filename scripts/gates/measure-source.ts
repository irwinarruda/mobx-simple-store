import path from "node:path";
import ts from "typescript";
import type { Measurement } from "./gate.ts";

export type SourceFunction = {
  name: string;
  file: string;
  line: number;
  decisions: number;
};

const Loops = new Set([
  ts.SyntaxKind.ForStatement,
  ts.SyntaxKind.ForInStatement,
  ts.SyntaxKind.ForOfStatement,
  ts.SyntaxKind.WhileStatement,
  ts.SyntaxKind.DoStatement,
]);
const Branches = new Set([
  ts.SyntaxKind.IfStatement,
  ts.SyntaxKind.ConditionalExpression,
  // Much of this library is types, and they branch too
  ts.SyntaxKind.ConditionalType,
  ts.SyntaxKind.CaseClause,
  ts.SyntaxKind.CatchClause,
]);
const Operators = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

// A decision is a place where the code can go two ways, which a reader has to follow
// and a test has to cover. It is cyclomatic complexity without the 1 per function.
function isDecision(node: ts.Node) {
  return (
    Loops.has(node.kind) ||
    Branches.has(node.kind) ||
    (ts.isBinaryExpression(node) && Operators.has(node.operatorToken.kind))
  );
}

function nameOf(node: ts.SignatureDeclaration) {
  const owner = node.name ?? (node.parent as ts.NamedDeclaration).name;
  return ts.isConstructorDeclaration(node)
    ? "constructor"
    : (owner?.getText() ?? "a callback");
}

export function readSource(file: string, source: ts.SourceFile) {
  const functions: SourceFunction[] = [];
  const codeLines = new Set<number>();
  let decisions = 0;

  function visit(node: ts.Node, owner?: SourceFunction) {
    let current = owner;
    if (ts.isFunctionLike(node) && "body" in node && node.body) {
      const { line } = source.getLineAndCharacterOfPosition(
        node.getStart(source)
      );
      current = { name: nameOf(node), file, line: line + 1, decisions: 0 };
      functions.push(current);
    }
    if (isDecision(node)) {
      decisions++;
      if (current) {
        current.decisions++;
      }
    }
    const children = node
      .getChildren(source)
      .filter((child) => !ts.isJSDoc(child));
    if (children.length === 0 && node.getWidth(source) > 0) {
      const first = source.getLineAndCharacterOfPosition(node.getStart(source));
      const last = source.getLineAndCharacterOfPosition(node.getEnd());
      for (let line = first.line; line <= last.line; line++) {
        codeLines.add(line);
      }
    }
    for (const child of children) {
      visit(child, current);
    }
  }

  visit(source);
  return { file, functions, decisions, lines: codeLines.size };
}

function isLoaded(node: ts.Statement) {
  if (ts.isExportDeclaration(node)) {
    return !node.isTypeOnly;
  }
  return (
    ts.isImportDeclaration(node) &&
    node.importClause?.phaseModifier !== ts.SyntaxKind.TypeKeyword
  );
}

// Files that load each other, directly or through others. Types do not count, because
// they are gone from the built code.
export function findCycles(imports: Record<string, string[]>) {
  return Object.keys(imports).filter((file) => {
    const reached = new Set(imports[file]);
    for (const next of reached) {
      for (const target of imports[next] ?? []) {
        reached.add(target);
      }
    }
    return reached.has(file);
  });
}

export function measureSource(folder: string): Measurement[] {
  const config = path.join(folder, "tsconfig.json");
  const { options, fileNames } = ts.parseJsonConfigFileContent(
    ts.readConfigFile(config, ts.sys.readFile).config,
    ts.sys,
    folder
  );
  const isSource = (file: string) => file.startsWith(`${folder}/src/`);
  const program = ts.createProgram(fileNames.filter(isSource), options);
  // This is what links every node to its parent
  program.getTypeChecker();
  const sources = program
    .getSourceFiles()
    .filter(({ fileName }) => isSource(fileName));
  if (sources.length === 0) {
    throw new Error(`There is no source in ${folder}/src`);
  }

  const shorten = (file: string) => path.relative(folder, file);
  const files = sources.map((source) =>
    readSource(shorten(source.fileName), source)
  );
  const imports = Object.fromEntries(
    sources.map((source) => [
      shorten(source.fileName),
      source.statements.filter(isLoaded).flatMap((node) => {
        const { moduleSpecifier } = node as ts.ImportDeclaration;
        if (!moduleSpecifier) {
          return [];
        }
        const target = ts.resolveModuleName(
          (moduleSpecifier as ts.StringLiteral).text,
          source.fileName,
          options,
          ts.sys
        ).resolvedModule?.resolvedFileName;
        return target && isSource(target) ? [shorten(target)] : [];
      }),
    ])
  );
  const functions = files
    .flatMap((file) => file.functions)
    .sort((a, b) => b.decisions - a.decisions);
  const cycles = findCycles(imports);
  const total = (key: "lines" | "decisions") =>
    files.reduce((sum, file) => sum + file[key], 0);
  const largest = (key: "lines" | "decisions") =>
    [...files]
      .sort((a, b) => b[key] - a[key])
      .slice(0, 5)
      .map((file) => `${file.file}: ${file[key]}`);

  return [
    {
      id: "source-lines",
      measured: total("lines"),
      details: largest("lines"),
    },
    {
      id: "source-decisions",
      measured: total("decisions"),
      details: largest("decisions"),
    },
    {
      id: "function-decisions",
      measured: functions[0].decisions,
      details: functions
        .slice(0, 5)
        .map(
          ({ name, file, line, decisions }) =>
            `${name} at ${file}:${line}: ${decisions}`
        ),
    },
    { id: "import-cycles", measured: cycles.length, details: cycles },
  ];
}
