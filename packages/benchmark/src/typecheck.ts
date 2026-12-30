import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const ModelCount = 100;

// The same store in both libraries: every model has ten properties, two views, two
// actions, and the model before it as a child and as a list.
function createMssModel(i: number) {
  const child = i % 5 === 0 ? "Base" : `Model${i - 1}`;
  return `
const Model${i} = types
  .model({
    id: types.number, name${i}: types.string, active: types.boolean,
    note: types.maybeNull(types.string), count: types.number, tags: types.array(types.string),
    price: types.number, code: types.string, child: ${child}, list: types.array(${child}),
  })
  .views({
    get total() { return this.price * this.count; },
    get title() { return this.name${i} + this.child.id; },
  })
  .actions({
    setPrice(price: number) { this.price = price; },
    rename(name: string) { this.name${i} = name; this.setPrice(this.list.length); },
  });
export function use${i}(store: ParseModel<typeof Model${i}>, json: ParseJSON<typeof Model${i}>) {
  store.rename(json.name${i});
  return store.total + store.child.id + store.list[0].id + json.child.id;
}`;
}

function createMstModel(i: number) {
  const child = i % 5 === 0 ? "Base" : `Model${i - 1}`;
  return `
const Model${i} = types
  .model({
    id: types.number, name${i}: types.string, active: types.boolean,
    note: types.maybeNull(types.string), count: types.number, tags: types.array(types.string),
    price: types.number, code: types.string, child: ${child}, list: types.array(${child}),
  })
  .views((self) => ({
    get total() { return self.price * self.count; },
    get title() { return self.name${i} + self.child.id; },
  }))
  .actions((self) => {
    function setPrice(price: number) { self.price = price; }
    function rename(name: string) { self.name${i} = name; setPrice(self.list.length); }
    return { setPrice, rename };
  });
export function use${i}(store: Instance<typeof Model${i}>, json: SnapshotIn<typeof Model${i}>) {
  store.rename(json.name${i});
  return store.total + store.child.id + store.list![0].id + json.child.id;
}`;
}

const Sources = {
  mss: {
    header: `import { types, type ParseJSON, type ParseModel } from "mobx-simple-store";`,
    createModel: createMssModel,
  },
  mst: {
    header: `import { types, type Instance, type SnapshotIn } from "mobx-state-tree";`,
    createModel: createMstModel,
  },
};

function runTsc(file: string) {
  const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
  const flags =
    "--noEmit --strict --skipLibCheck --ignoreConfig --target esnext --module esnext --moduleResolution bundler --types node --extendedDiagnostics";
  const output = execFileSync(
    process.execPath,
    [tsc, ...flags.split(" "), file],
    { encoding: "utf8" }
  );
  const read = (name: string) =>
    Number(output.match(new RegExp(`^${name}:\\s+([\\d.]+)`, "m"))![1]);
  return {
    instantiations: read("Instantiations"),
    types: read("Types"),
    checkTime: read("Check time"),
  };
}

export function measureTypes(
  folder: string,
  libraries = Object.keys(Sources),
  runs = 8
) {
  mkdirSync(folder, { recursive: true });
  const files = Object.entries(Sources)
    .filter(([name]) => libraries.includes(name))
    .map(([name, { header, createModel }]) => {
      const file = path.join(folder, `${name}.types.ts`);
      const models = Array.from({ length: ModelCount }, (_, i) =>
        createModel(i)
      );
      writeFileSync(
        file,
        `${header}\nconst Base = types.model({ id: types.number });\n${models.join("\n")}\n`
      );
      return { name, file };
    });
  const results: Record<string, any> = {};
  // One library after the other in each run, so a slow moment falls on both
  for (let run = 0; run < runs; run++) {
    for (const { name, file } of files) {
      const { instantiations, types, checkTime } = runTsc(file);
      results[name] ??= { instantiations, types, checkTimes: [] };
      results[name].checkTimes.push(checkTime);
    }
  }
  return results;
}
