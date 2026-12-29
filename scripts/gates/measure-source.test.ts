import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ts from "typescript";
import { findCycles, readSource } from "./measure-source.ts";

function read(code: string) {
  const source = ts.createSourceFile(
    "a.ts",
    code,
    ts.ScriptTarget.Latest,
    true
  );
  return readSource("a.ts", source);
}

describe("reading source", () => {
  it("counts lines of code, without comments and empty lines", () => {
    const code =
      "// a note\n\n/** a\n long note */\nconst a = `x\ny`;\n\nf(a);\n";
    assert.equal(read(code).lines, 3);
  });
  it("counts every place where the code can go two ways", () => {
    const cases: [string, number][] = [
      ["a;", 0],
      ["if (a) b; else c;", 1],
      ["a ? b : c;", 1],
      ["a && b || c;", 2],
      ["a ?? b; a ??= b;", 2],
      ["for (const a of b) c;", 1],
      ["while (a) b;", 1],
      ["switch (a) { case 1: case 2: b; default: c; }", 2],
      ["try { a; } catch { b; }", 1],
      ["type A<T> = T extends string ? 1 : 2;", 1],
    ];
    for (const [code, decisions] of cases) {
      assert.equal(read(code).decisions, decisions, code);
    }
  });
  it("gives each function its own decisions, and names it", () => {
    const { functions } = read(
      "function a() { if (x) y; const b = () => x && y; }\nconst o = { c() { return x ? 1 : 2; } };"
    );
    assert.deepEqual(
      functions.map(({ name, line, decisions }) => [name, line, decisions]),
      [
        ["a", 1, 1],
        ["b", 1, 1],
        ["c", 2, 1],
      ]
    );
  });
});

describe("import cycles", () => {
  it("finds direct and longer circles, and nothing else", () => {
    assert.deepEqual(
      findCycles({ a: ["b"], b: ["c"], c: ["a"], d: ["a"], e: [] }),
      ["a", "b", "c"]
    );
    assert.deepEqual(findCycles({ a: ["b", "c"], b: ["c"], c: [] }), []);
  });
});
