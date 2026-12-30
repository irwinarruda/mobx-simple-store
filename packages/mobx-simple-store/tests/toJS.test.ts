import {
  action,
  autorun,
  toJS as mobxToJS,
  remove,
  runInAction,
  set,
  spy,
  untracked,
} from "mobx";

import { types } from "../src";

const model = types
  .model({
    bar1: types
      .model({ baz: types.string })
      .views({
        get test() {
          return `${this.baz}!`;
        },
      })
      .actions({ runTest() {} }),
    bar2: types.maybeNull(
      types
        .model({ baz: types.string })
        .views({
          get test() {
            return `${this.baz}!`;
          },
        })
        .actions({ runTest() {} })
    ),
    bar3: types.optional(
      types
        .model({
          baz: types.string,
        })
        .views({
          get test() {
            return `${this.baz}!`;
          },
        })
        .actions({ runTest() {} })
    ),
    foo1: types.array(types.string),
    foo2: types.array(
      types
        .model({
          baz: types.string,
          bar: types.model({ baz: types.boolean }).actions({ test() {} }),
        })
        .views({
          get test() {
            return `${this.baz}!!`;
          },
        })
        .actions({ runTest() {} })
    ),
    foo3: types.maybeNull(
      types.array(
        types
          .model({ baz: types.string })
          .views({
            get test() {
              return `${this.baz}!`;
            },
          })
          .actions({ runTest() {} })
      )
    ),
    foo4: types.optional(
      types.array(
        types
          .model({ baz: types.string })
          .views({
            get test() {
              return `${this.baz}!`;
            },
          })
          .actions({ runTest() {} })
      )
    ),
  })
  .views({
    get test() {
      return this.foo1.length;
    },
  });

function createModelData(addition?: any) {
  return {
    ...addition,
    bar1: { baz: "baz", ...addition?.bar1 },
    bar2: { baz: "baz", ...addition?.bar2 },
    bar3: { baz: "bar3", ...addition?.bar3 },
    foo1: ["foo1", ...(addition?.foo1 ?? [])],
    foo2: [
      {
        baz: "baz",
        bar: { baz: true },
        ...addition?.foo2?.[0],
      },
    ],
    foo3: [{ baz: "baz", ...addition?.foo3?.[0] }],
    foo4: [{ baz: "foo4", ...addition?.foo4?.[0] }],
  };
}

describe("toJS", () => {
  test("toJS must be defined in types.model.create(), the root", () => {
    const store = types.model({}).create({});
    expect(store).toHaveProperty("toJS");
  });
  test("toJS must be defined in types.model", () => {
    const store = model.create(createModelData());
    expect(store.bar1).toHaveProperty("toJS");
  });
  test("toJS must be defined in types.array", () => {
    const store = model.create(createModelData());
    expect(store.foo1).toHaveProperty("toJS");
    expect(store.foo2).toHaveProperty("toJS");
  });
  test("toJS must be defined in types.array's children (Model)", () => {
    const store = model.create(createModelData());
    expect(store.foo2[0]).toHaveProperty("toJS");
  });
  test("toJS must be defined in types.maybeNull's children (Array or Model)", () => {
    const store = model.create(createModelData());
    expect(store.bar2).toHaveProperty("toJS");
    expect(store.foo3).toHaveProperty("toJS");
  });
  test("toJS must be defined in types.optional's children (Model or Array)", () => {
    const store = model.create(createModelData());
    expect(store.bar3).toHaveProperty("toJS");
    expect(store.foo4).toHaveProperty("toJS");
  });
  test("toJS in the root must return the sabe object as created", () => {
    const store = model.create(createModelData());
    expect(store.toJS!()).toStrictEqual(createModelData());
  });
  test("toJS in types.array must return the sabe array as created", () => {
    const store = model.create(createModelData());
    expect(store.foo2.toJS!()).toStrictEqual(createModelData().foo2);
  });
  test("toJS in the root must return the same object as created with the includeViews option", () => {
    const modelData = createModelData({
      bar1: { test: "baz!" },
      bar2: { test: "baz!" },
      bar3: { test: "bar3!" },
      foo1: ["any"],
      foo2: [{ test: "baz!!" }],
      foo3: [{ test: "baz!" }],
      foo4: [{ test: "foo4!" }],
      test: 2,
    });
    const store = model.create(modelData);
    expect(store.toJS!({ includeViews: true })).toStrictEqual(modelData);
    expect(store.toJS!({ includeViews: false })).not.toStrictEqual(modelData);
  });
  test("toJS in types.array must return the same array as created with the includeViews option", () => {
    const modelData = createModelData({
      foo2: [{ test: "baz!!" }],
    });
    const store = model.create(modelData);
    expect(store.foo2.toJS!({ includeViews: true })).toStrictEqual(
      modelData.foo2
    );
    expect(store.foo2.toJS!({ includeViews: false })).not.toStrictEqual(
      modelData.foo2
    );
  });
  test("toJS must leave out the views that take arguments", () => {
    const store = types
      .model({ n: types.number })
      .views({
        times(amount: number) {
          return this.n * amount;
        },
        get double() {
          return this.times(2);
        },
      })
      .create({ n: 1 });
    const json = store.toJS!({ includeViews: true });
    expect(json).toStrictEqual({ n: 1, double: 2 });
    // @ts-expect-error
    json.times;
  });
});

describe("other ways of reading a store as plain data", () => {
  test("JSON.stringify must give the same data as toJS", () => {
    const store = model.create(createModelData());
    expect(JSON.parse(JSON.stringify(store))).toStrictEqual(createModelData());
    expect(JSON.parse(JSON.stringify(store.foo2))).toStrictEqual(
      createModelData().foo2
    );
  });
  test("JSON.stringify must be reactive", () => {
    const store = model.create(createModelData());
    const seen: string[] = [];
    const dispose = autorun(() => {
      seen.push(JSON.parse(JSON.stringify(store)).foo2[0].baz);
    });
    runInAction(() => (store.foo2[0].baz = "new"));
    dispose();
    expect(seen).toStrictEqual(["baz", "new"]);
  });
  test("a copy of a store must have its properties and no internal names", () => {
    const store = model.create(createModelData());
    expect(Object.keys({ ...store }).sort()).toStrictEqual(
      Object.keys(createModelData()).sort()
    );
    expect(store).toEqual(createModelData());
    expect(mobxToJS(store)).toStrictEqual(createModelData());
  });
});

describe("toJS of a whole tree", () => {
  const Tag = types.model({ name: types.string });
  const Row = types
    .model({
      id: types.constant<number>(),
      price: types.number,
      note: types.maybeNull(types.string),
      meta: types.frozen<any>(),
      any: types.string as any,
      tag: types.maybeNull(Tag),
      labels: types.array(types.string),
      tags: types.array(types.maybeNull(Tag)),
    })
    .views({
      get double() {
        return this.price * 2;
      },
    });
  const Table = types.model({ rows: types.array(Row), first: Row });
  const createRow = (id: number) => ({
    id,
    price: id,
    note: null,
    meta: { a: id },
    any: { list: [id], when: new Date(0) },
    tag: { name: `tag ${id}` },
    labels: ["a"],
    tags: [{ name: "b" }, null],
  });
  const createData = () => ({
    rows: [createRow(1), createRow(2)],
    first: createRow(3),
  });
  const createTable = () => Table.create(createData()) as any;

  // How many times a reaction runs when `write` changes what it may have read
  function countRuns(read: () => void, write: () => void) {
    let runs = 0;
    const stop = autorun(() => {
      read();
      runs++;
    });
    runInAction(write);
    stop();
    return runs;
  }

  test("must not start an action for each model, only for each list of them", () => {
    const table = createTable();
    const actions: string[] = [];
    const stop = spy((event) => {
      if (event.type === "action") {
        actions.push(event.name);
      }
    });
    table.toJS();
    stop();
    // The table, its rows and the tags of three rows, but not three rows and six tags
    expect(actions).toStrictEqual(Array(5).fill("toJS"));
    expect(table.rows[0].toJS).toBe(table.first.toJS);
  });
  test("must have the keys in the order of the model", () => {
    const text = JSON.stringify(createData());
    expect(JSON.stringify(createTable().toJS())).toBe(text);
    expect(JSON.stringify(createTable())).toBe(text);
  });
  test("edits of the result must not reach the store or the next result", () => {
    const table = createTable();
    const json = table.toJS();
    json.rows[0].price = 99;
    json.rows[0].tag.name = "edited";
    json.rows[0].labels.push("edited");
    json.rows[1].tags.pop();
    json.rows.pop();
    expect(table.toJS()).toStrictEqual(createData());
  });
  test("frozen values must be the same object", () => {
    const table = createTable();
    expect(table.toJS().rows[0].meta).toBe(table.rows[0].meta);
    expect(table.rows.toJS()[0].meta).toBe(table.rows[0].meta);
  });
  test("must have what was written before it, also in an action that fails", () => {
    const table = createTable();
    const failingAction = () =>
      runInAction(() => {
        table.rows[0].price = 8;
        table.rows[0].tag = null;
        table.rows[1].tag.name = "new";
        expect(table.toJS().rows[0]).toMatchObject({ price: 8, tag: null });
        table.rows[0].price = 9;
        throw new Error("fails");
      });
    expect(failingAction).toThrow("fails");
    const data = createData() as any;
    Object.assign(data.rows[0], { price: 9, tag: null });
    data.rows[1].tag.name = "new";
    expect(table.toJS()).toStrictEqual(data);
  });
  test("must have the views of every model with includeViews", () => {
    const { rows, first } = createTable().toJS({ includeViews: true });
    expect([rows[0].double, rows[1].double, first.double]).toStrictEqual([
      2, 4, 6,
    ]);
  });
  test("must be reactive, in a model and in a list", () => {
    const table = createTable();
    const args = { includeViews: true };
    const setPrice = () => table.rows[0].price++;
    const setTag = () => (table.rows[0].tag.name += "!");
    const addRow = () => table.rows.push(createRow(4));
    for (const write of [setPrice, setTag, addRow]) {
      expect(countRuns(() => table.toJS(args), write)).toBe(2);
      expect(countRuns(() => table.rows.toJS(args), write)).toBe(2);
      expect(countRuns(() => JSON.stringify(table), write)).toBe(2);
      expect(countRuns(() => untracked(() => table.toJS()), write)).toBe(1);
      expect(countRuns(() => action(() => table.toJS())(), write)).toBe(1);
    }
  });
  test("must show a refresh that keeps the rows", () => {
    const table = createTable();
    const seen: any[] = [];
    const show = (read: () => any) => autorun(() => seen.push(read()));
    const stops = [
      show(() => table.toJS().rows[0].price),
      show(() => table.rows.toJS()[0].price),
      show(() => table.rows.map((row: any) => row.toJS())[0].price),
    ];
    const [row] = table.rows;
    runInAction(() => {
      table.rows = [{ ...createRow(1), price: 50 }, createRow(2)];
    });
    for (const stop of stops) {
      stop();
    }
    expect(table.rows[0]).toBe(row);
    expect(seen).toStrictEqual([1, 1, 1, 50, 50, 50]);
  });
  test("must call a custom toJS inside other models and lists", () => {
    const Custom = types.model({ n: types.number }).actions({
      toJS(args?: { includeViews?: boolean }): any {
        return this.n > 1 ? null : { custom: this.n, args };
      },
    });
    const store = types
      .model({ one: Custom, list: types.array(types.maybeNull(Custom)) })
      .create({
        one: { n: 1 },
        list: [null, { n: 1 }, { n: 2 }],
      } as any) as any;
    const args = { includeViews: true };
    const custom = { custom: 1, args };
    expect(store.toJS(args)).toStrictEqual({
      one: custom,
      list: [null, custom, null],
    });
    expect(store.list.toJS(args)).toStrictEqual([null, custom, null]);
    expect(JSON.stringify(store)).toBe(
      '{"one":{"n":1},"list":[null,{"n":1},{"n":2}]}'
    );
  });
  test("must export only its own model when a custom toJS or other object uses it", () => {
    const base = Tag.create({ name: "base" });
    // The new property goes first, so the name has another position in this model
    const Extended = types
      .compose(types.model({ secret: types.string }), Tag)
      .actions({
        toJS(args?: { includeViews?: boolean }): any {
          return { ...base.toJS!.call(this, args), extended: true };
        },
      });
    const Holder = types.model({ one: Extended, list: types.array(Extended) });
    const data = { secret: "s", name: "a" };
    const json = { name: "a", extended: true };
    const store = Holder.create({ one: data, list: [data] } as any) as any;
    expect(store.one.toJS()).toStrictEqual(json);
    expect(store.toJS()).toStrictEqual({ one: json, list: [json] });
    expect(base.toJS!.call({ name: "plain" })).toStrictEqual({ name: "plain" });
  });
  test("a custom toJS that is a view must be reactive", () => {
    const Custom = types.model({ n: types.number }).views({
      toJS(): any {
        return this.n;
      },
    });
    const store = types
      .model({ list: types.array(Custom) })
      .create({ list: [{ n: 1 }] }) as any;
    const write = () => store.list[0].n++;
    expect(countRuns(() => store.list.toJS(), write)).toBe(2);
    expect(countRuns(() => store.toJS(), write)).toBe(2);
    expect(store.toJS()).toStrictEqual({ list: [3] });
  });
  test("must call a toJS that a test replaced in one object", () => {
    const table = createTable();
    table.rows[1].toJS = () => "replaced";
    table.first.toJS = () => "replaced";
    const data = { rows: [createRow(1), "replaced"], first: "replaced" };
    expect(table.toJS()).toStrictEqual(data);
    expect(table.rows.toJS()).toStrictEqual(data.rows);
  });
  test("must export a store that is kept in a property without a model", () => {
    const tag = Tag.create({ name: "a" });
    const store = types
      .model({ raw: types.frozen<any>(), fixed: types.constant<any>() })
      .create({ raw: tag, fixed: tag });
    runInAction(() => (tag.name = "b"));
    const json = store.toJS!();
    expect(json).toStrictEqual({ raw: { name: "b" }, fixed: { name: "b" } });
    expect(json.raw).not.toBe(tag);
  });
  test("must read a property that a view or an action replaced", () => {
    const store = types
      .model({ a: types.number, toJS: types.number as any, b: types.number })
      .views({
        get a() {
          return this.b + 1;
        },
      } as any)
      .create({ a: 1, toJS: 2, b: 3 }) as any;
    expect(store.toJS()).toStrictEqual({ a: 4, toJS: store.toJS, b: 3 });
  });
  test("must have what MobX changed in the object", () => {
    const { first } = createTable();
    set(first, "price", 5);
    expect(first.toJS()).toStrictEqual({ ...createRow(3), price: 5 });
    remove(first, "price");
    expect(first.toJS()).toStrictEqual({ ...createRow(3), price: undefined });
  });
  test("must leave out a property that was deleted", () => {
    const table = createTable();
    delete table.first.note;
    delete table.rows[0].price;
    const data = createData() as any;
    delete data.first.note;
    delete data.rows[0].price;
    expect(JSON.stringify(table.toJS())).toBe(JSON.stringify(data));
    expect(JSON.stringify(table.rows.toJS())).toBe(JSON.stringify(data.rows));
  });
  test("must use a getter that was replaced", () => {
    const table = createTable();
    jest.spyOn(table.first, "price", "get").mockReturnValue(42);
    Object.defineProperty(table.rows[0], "price", { get: () => 43 });
    const { first, rows } = table.toJS();
    expect([first.price, rows[0].price, rows[1].price]).toStrictEqual([
      42, 43, 2,
    ]);
    expect(table.rows.toJS()[0].price).toBe(43);
  });
  test("must use the values of a clone, or of an object around the store", () => {
    const { first } = createTable();
    const data = { ...createRow(3), price: 5 };
    // As `cloneDeep` of lodash does
    const clone = Object.assign(
      Object.create(Object.getPrototypeOf(first)),
      data
    );
    const child = Object.create(first, { price: { value: 5 } });
    const proxy = new Proxy(first, {
      get: (store, name) => (name === "price" ? 5 : store[name]),
    });
    for (const object of [clone, child, proxy]) {
      expect(object.toJS()).toStrictEqual(data);
    }
  });
});
