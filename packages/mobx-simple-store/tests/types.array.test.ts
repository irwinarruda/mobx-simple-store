import { inspect } from "node:util";
import { autorun, configure, observable, runInAction } from "mobx";

import { types } from "../src";

const model = types
  .model({
    a: types.array(types.string),
    am: types.array(types.maybeNull(types.model({ n: types.number }))),
    ao: types.array(types.optional(types.model({ n: types.number }))),
    amn: types.maybeNull(types.array(types.string)),
    aon: types.optional(types.array(types.string)),
  })
  .actions({
    setA() {
      this.a.push("a");
      this.a.push("b");
      this.a.push("c");
    },
    setAm() {
      this.am.push({ n: 1 });
      this.am.push(undefined);
      this.am.push({ n: 3 });
    },
    setAo() {
      this.ao.push({ n: 1 });
      this.ao.push(undefined);
      this.ao.push({ n: 3 });
    },
    setAmn() {
      this.amn = [];
      this.amn.push("a");
      this.amn.push("b");
    },
    setAon() {
      this.aon = [];
      this.aon.push("a");
      this.aon.push("b");
    },
  });

describe("types.array", () => {
  test("types.array of primitive values must work", () => {
    const store = model.create({
      a: [],
      am: [],
      ao: [],
    });
    expect(store.a).toStrictEqual([]);
    store.setA();
    expect(store.a).toStrictEqual(["a", "b", "c"]);
  });
  test("types.array of maybeNull must work", () => {
    const store = model.create({
      a: [],
      am: [],
      ao: [],
    });
    expect(store.am).toStrictEqual([]);
    store.setAm();
    expect(store.am).toStrictEqual([{ n: 1 }, undefined, { n: 3 }]);
  });
  test("types.array of optional must work", () => {
    const store = model.create({
      a: [],
      am: [],
      ao: [],
    });
    expect(store.ao).toStrictEqual([]);
    store.setAo();
    expect(store.ao).toStrictEqual([{ n: 1 }, undefined, { n: 3 }]);
  });
  test("types.maybeNull(types.array) must work even after assgned a new value", () => {
    const store = model.create({
      a: [],
      am: [],
      ao: [],
    });
    expect(store.amn).toBe(undefined);
    store.setAmn();
    expect(store.amn).toStrictEqual(["a", "b"]);
  });
  test("types.optional(types.array) must work even after assgned a new value", () => {
    const store = model.create({
      a: [],
      am: [],
      ao: [],
    });
    expect(store.aon).toBe(undefined);
    store.setAon();
    expect(store.aon).toStrictEqual(["a", "b"]);
  });
});

describe("types.array of models", () => {
  const Item = types
    .model({ n: types.number })
    .views({
      get double() {
        return this.n * 2;
      },
    })
    .actions({
      increment() {
        this.n++;
      },
    });
  const Store = types.model({
    items: types.array(Item),
    optionalItems: types.array(types.maybeNull(Item)),
  });

  function createStore() {
    return Store.create({
      items: [{ n: 3 }, { n: 1 }, { n: 2 }],
      optionalItems: [{ n: 1 }, undefined],
    });
  }

  // The array type hides the MobX-only methods (clear, replace, spliceWithArray)
  function createItems() {
    return createStore().items as any;
  }

  function expectModels(items: any, numbers: number[]) {
    expect(items.toJS()).toStrictEqual(numbers.map((n) => ({ n })));
    for (const item of items) {
      expect(item.double).toBe(item.n * 2);
    }
  }

  test("only the MobX proxy must wrap the array", () => {
    const layers = inspect(createItems(), { showProxy: true });
    expect(layers).toMatch(/^Proxy \[/);
    expect(layers).not.toMatch(/^Proxy \[\s*Proxy \[/);
  });
  test("every way of adding data must create models", () => {
    const items = createItems();
    items.push({ n: 4 }, { n: 5 });
    items.unshift({ n: 0 });
    items.splice(1, 1, { n: 30 });
    items.spliceWithArray(2, 1, [{ n: 10 }]);
    items[items.length] = { n: 6 };
    expectModels(items, [0, 30, 10, 2, 4, 5, 6]);
    items.replace([{ n: 7 }]);
    expectModels(items, [7]);
  });
  test("every way of removing data must work", () => {
    const items = createItems();
    items.splice(2);
    expectModels(items, [3, 1]);
    items.length = 1;
    expectModels(items, [3]);
    items.clear();
    expectModels(items, []);
  });
  test("an empty object must be read as an empty list", () => {
    const items = createItems();
    items.replace({});
    expectModels(items, []);
    const store = types
      .model({ names: types.array(types.string) })
      .create({ names: {} as any });
    expect(store.names).toStrictEqual([]);
  });
  test("setting an index must update the model that is already there", () => {
    const items = createItems();
    const first = items[0];
    items[0] = { n: 9 };
    expect(items[0]).toBe(first);
    expectModels(items, [9, 1, 2]);
  });
  test("swapping models by index must not lose any of them", () => {
    const { items } = createStore();
    [items[0], items[2]] = [items[2], items[0]];
    expectModels(items, [2, 1, 3]);
    items[0].increment();
    expectModels(items, [3, 1, 3]);
  });
  test("setting an index to a model must create a copy", () => {
    const { items } = createStore();
    const [first, second] = items;
    items[0] = second;
    items[1] = second;
    expect(items[0]).not.toBe(second);
    expect(items[1]).toBe(second);
    second.increment();
    expect(first.n).toBe(3);
    expectModels(items, [1, 2, 2]);
  });
  test("setting an index must work with empty values", () => {
    const { optionalItems } = createStore();
    optionalItems[0] = undefined;
    optionalItems[1] = { n: 5 } as any;
    expect(optionalItems[0]).toBe(undefined);
    expect(optionalItems[1]!.double).toBe(10);
  });
  test("moving models must keep the same models", () => {
    const store = createStore();
    const [three, one, two] = store.items;
    store.items.sort((a, b) => a.n - b.n);
    expect([...store.items]).toEqual([one, two, three]);
    expect(store.items[0]).toBe(one);
    store.items = store.items.filter((item) => item.n > 1) as any;
    expect(store.items[0]).toBe(two);
    expect(store.items[1]).toBe(three);
  });
  test("rows that stay must keep the same models, in any order", () => {
    const Row = types.model({ n: types.number });
    const orders = [
      [0, 1, 2, 3],
      [1, 3],
      [3],
      [],
      [3, 2, 1, 0],
      [1, 0, 3],
      [0, 3, 1, 2],
      [2, 3, 0, 1],
    ];
    for (const order of orders) {
      const store = types
        .model({ rows: types.array(Row) })
        .create({ rows: [{ n: 0 }, { n: 1 }, { n: 2 }, { n: 3 }] });
      const rows = store.rows.slice();
      store.rows = order.map((n) => rows[n]) as any;
      expect(store.rows.map((row) => rows.indexOf(row))).toStrictEqual(order);
    }
  });
  test("a model that is twice in the new list must be copied once", () => {
    for (const order of [
      [0, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
    ]) {
      const store = createStore();
      const rows = store.items.slice();
      store.items = order.map((index) => rows[index]) as any;
      const kept = store.items.filter((item) => rows.includes(item));
      expect(new Set(store.items).size).toBe(3);
      expect(kept).toHaveLength(2);
      expectModels(
        store.items,
        order.map((index) => rows[index].n)
      );
    }
  });
  test("rows that stay must work next to new data and empty values", () => {
    const { optionalItems } = createStore();
    const [first] = optionalItems;
    const items = optionalItems as any;
    items.replace([undefined, { n: 5 }, first, null, { n: 6 }]);
    expect(items[2]).toBe(first);
    expect(items.toJS()).toStrictEqual([
      undefined,
      { n: 5 },
      { n: 1 },
      null,
      { n: 6 },
    ]);
    const [, five] = items;
    items.replace([first, undefined, five]);
    expect(items[0]).toBe(first);
    expect(items[2]).toBe(five);
  });
  test("a list that comes as an object with keys must be read as a list", () => {
    const items = createItems();
    items.replace({ 3: { n: 7 }, 8: { n: 9 } });
    expectModels(items, [7, 9]);
    const store = Store.create({
      items: { a: { n: 1 }, b: { n: 2 } } as any,
      optionalItems: [],
    });
    expectModels(store.items, [1, 2]);
  });
  // MobX 6 only: MobX 7 always uses proxies
  test("lists that MobX makes without proxies must keep their items", () => {
    configure({ useProxies: "never" } as any);
    try {
      const Row = types.model({ items: types.array(Item) });
      const store = types.model({ rows: types.array(Row) }).create({
        rows: [{ items: [{ n: 1 }, { n: 2 }] }, { items: [{ n: 3 }] }],
      });
      const [first, second] = store.rows.slice();
      runInAction(() => {
        store.rows[0] = second;
        store.rows[1] = first;
      });
      expectModels(store.rows[0].items, [3]);
      expectModels(store.rows[1].items, [1, 2]);
      const [one, two] = store.rows;
      const items = one.items;
      one.items = two.items;
      two.items = items;
      expectModels(one.items, [1, 2]);
      expectModels(two.items, [3]);
      two.items = observable.array([{ n: 4 }, { n: 5 }]) as any;
      expectModels(two.items, [4, 5]);
    } finally {
      configure({ useProxies: "always" } as any);
    }
  });
  test("a list that comes as nothing must be read as an empty list", () => {
    const items = createItems();
    items.replace(null as any);
    expect(items).toHaveLength(0);
    expect(types.array(Item).create(undefined as any)).toHaveLength(0);
  });
  test("adding a model that lives elsewhere must create a copy", () => {
    const store = createStore();
    const other = createStore();
    store.items.push(other.items[0], store.items[0]);
    expect(store.items[3]).not.toBe(other.items[0]);
    expect(store.items[4]).not.toBe(store.items[0]);
    expectModels(store.items, [3, 1, 2, 3, 3]);
  });
  test("an invalid item must point to its index and change nothing", () => {
    const items = createItems();
    expect(() => items.push({ n: 4 }, {})).toThrow(
      'at /items[4]: Missing data for property "n"'
    );
    expectModels(items, [3, 1, 2]);
  });
  test("changes must be reactive", () => {
    const { items } = createStore();
    const seen: number[] = [];
    const dispose = autorun(() => {
      seen.push(items.reduce((sum, item) => sum + item.double, 0));
    });
    runInAction(() => items.push({ n: 4 }));
    items[0].increment();
    runInAction(() => (items[0] = { n: 0 } as any));
    runInAction(() => (items.length = 1));
    dispose();
    expect(seen).toStrictEqual([12, 20, 22, 14, 0]);
  });
});

describe("assigning a list the items it already has", () => {
  const Row = types.model({ id: types.number });
  const Store = types.model({
    names: types.array(types.string),
    numbers: types.array(types.number),
    rows: types.array(Row),
    maybeNames: types.maybeNull(types.array(types.string)),
    group: types.model({ names: types.array(types.string) }),
  });

  function createStore() {
    return Store.create({
      names: ["a", "b"],
      numbers: [NaN, 0],
      rows: [{ id: 1 }, { id: 2 }],
      maybeNames: ["a"],
      group: { names: ["a", "b"] },
    });
  }

  // How many times a reader of the whole list runs because of `write`
  function countRuns(list: any[], write: () => void) {
    let runs = 0;
    const dispose = autorun(() => {
      list.slice();
      runs++;
    });
    runInAction(write);
    dispose();
    return runs - 1;
  }

  test("must not notify", () => {
    const store = createStore();
    const { names, numbers, rows, group } = store;
    const maybeNames = store.maybeNames!;
    expect(countRuns(names, () => (store.names = ["a", "b"]))).toBe(0);
    expect(countRuns(numbers, () => (store.numbers = [NaN, 0]))).toBe(0);
    expect(countRuns(maybeNames, () => (store.maybeNames = ["a"]))).toBe(0);
    expect(
      countRuns(group.names, () => (store.group = { names: ["a", "b"] }))
    ).toBe(0);
    const [first, second] = rows;
    const allRows = rows.filter((row) => row.id > 0) as any;
    expect(countRuns(rows, () => (store.rows = allRows))).toBe(0);
    expect(store.rows[0]).toBe(first);
    expect(store.rows[1]).toBe(second);
  });
  test("must notify when an item, the order or the length changes", () => {
    const store = createStore();
    const { names, numbers, rows } = store;
    for (const next of [["a", "c"], ["c", "a"], ["c"], ["c", "a"], []]) {
      expect(countRuns(names, () => (store.names = next))).toBe(1);
      expect(names).toStrictEqual(next);
    }
    // MobX tells 0 and -0 apart too
    expect(countRuns(numbers, () => (store.numbers = [NaN, -0]))).toBe(1);
    expect(
      countRuns(rows, () => (store.rows = [{ id: 1 }, { id: 3 }] as any))
    ).toBe(1);
  });
  test("must follow a list from outside the store and nothing else", () => {
    const store = createStore();
    const source = observable(["a", "b"]);
    let runs = 0;
    const dispose = autorun(() => {
      runs++;
      store.names = source;
    });
    runInAction(() => store.names.push("c"));
    expect(runs).toBe(1);
    runInAction(() => source.push("d"));
    dispose();
    expect(runs).toBe(2);
    expect(store.names).toStrictEqual(["a", "b", "d"]);
  });
  test("must follow a list of rows from outside the store", () => {
    const store = createStore();
    const source = observable([{ id: 1 }], { deep: false });
    const dispose = autorun(() => {
      store.rows = source as any;
    });
    runInAction(() => source.push({ id: 2 }));
    dispose();
    expect(store.rows.map((row) => row.id)).toStrictEqual([1, 2]);
  });
});

describe("types.array on MobX 6 without proxies", () => {
  // MobX 7 has no such option and ignores it
  beforeAll(() => configure({ useProxies: "never" } as object));
  afterAll(() => configure({ useProxies: "always" } as object));

  const Product = types.model({
    id: types.number,
    items: types.array(types.model({ n: types.number })),
  });
  const Shop = types.model({
    products: types.array(Product),
    draft: types.maybeNull(Product),
  });
  const products = [
    { id: 1, items: [{ n: 1 }] },
    { id: 2, items: [{ n: 2 }, { n: 3 }] },
  ];

  test("copying a model must copy its lists", () => {
    const shop = Shop.create({ products });
    shop.draft = shop.products[0];
    expect(shop.draft).not.toBe(shop.products[0]);
    expect(shop.draft.toJS!()).toStrictEqual(products[0]);
  });
  test("swapping two models must keep their lists", () => {
    const shop = Shop.create({ products });
    const [first, second] = shop.products.slice();
    runInAction(() => {
      shop.products[0] = second;
      shop.products[1] = first;
    });
    expect(shop.products.toJS!()).toStrictEqual([products[1], products[0]]);
  });
  test("a list from another store or from MobX must keep its rows", () => {
    const shop = Shop.create({ products: [] });
    shop.products = Shop.create({ products }).products;
    expect(shop.products.toJS!()).toStrictEqual(products);
    shop.products = observable.array([products[1]]) as any;
    expect(shop.products.toJS!()).toStrictEqual([products[1]]);
    (shop.products as any).replace(observable.array(products));
    expect(shop.products.toJS!()).toStrictEqual(products);
  });
});
