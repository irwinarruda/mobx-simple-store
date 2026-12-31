import path from "node:path";
import ts from "typescript";

const FileName = path.join(__dirname, "example.ts");
const Source = `
import { types } from "../src";
export const Car = types.model({
  /** In cents */
  price: types.number,
  /** Written by the user */
  note: types.maybeNull(types.string),
  tags: types.array(types.string),
});
const car = Car.create({ price: 1, tags: [] });
car.price;
car.note;
car.toJS!().price;
car.toJS!().note;
`;

// What an editor asks TypeScript when someone points at a property
function createService() {
  const { config } = ts.readConfigFile("tsconfig.json", ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, ".");
  return ts.createLanguageService({
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    getCompilationSettings: () => ({ ...options, declaration: true }),
    getCurrentDirectory: ts.sys.getCurrentDirectory,
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    getScriptFileNames: () => [FileName],
    getScriptVersion: () => "1",
    getScriptSnapshot: (name) => {
      const text = name === FileName ? Source : ts.sys.readFile(name);
      return text === undefined
        ? undefined
        : ts.ScriptSnapshot.fromString(text);
    },
  });
}

const service = createService();

test.each([
  ["car.price", "price: types", "In cents"],
  ["car.note", "note: types", "Written by the user"],
  ["car.toJS!().price", "price: types", "In cents"],
  ["car.toJS!().note", "note: types", "Written by the user"],
])(
  "the editor must find where %s is declared",
  (usage, declaration, comment) => {
    const position = Source.indexOf(`\n${usage};`) + usage.length;
    const definitions = service.getDefinitionAtPosition(FileName, position);
    const info = service.getQuickInfoAtPosition(FileName, position);
    expect(definitions?.map(({ textSpan }) => textSpan.start)).toStrictEqual([
      Source.indexOf(declaration),
    ]);
    expect(ts.displayPartsToString(info?.documentation)).toBe(comment);
  }
);

test("the type of an exported model must only use names that the library exports", () => {
  const { outputFiles } = service.getEmitOutput(FileName, true);
  const used = outputFiles[0].text.match(/import\(.+?\)\.\w+/g);
  expect(new Set(used)).toStrictEqual(
    new Set([
      'import("../src").MSSModel',
      'import("../src").MSSOptional',
      'import("../src").MSSArray',
    ])
  );
});
