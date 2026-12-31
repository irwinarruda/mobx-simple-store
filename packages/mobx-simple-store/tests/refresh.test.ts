import {
  autorun,
  intercept,
  observable,
  observe,
  remove,
  runInAction,
  set,
  spy,
} from "mobx";
import { types } from "../src";
import { hiddenKey } from "../src/utils/hiddenKey";

const Tag = types.model({ name: types.string });
const Row = types.model({
  id: types.maybeNull(types.number),
  name: types.string,
  tag: types.maybeNull(Tag),
  items: types.optional(types.array(Tag)),
  words: types.optional(types.array(types.string)),
});
const Store = types.model({ rows: types.array(types.maybeNull(Row)) }).actions({
  load(rows: any) {
    this.rows = rows;
  },
});

function createStore(...rows: any[]) {
  return Store.create({ rows });
}

// Keeps only what the test wrote, without the properties that are undefined
function getJSON(store: any) {
  return JSON.parse(JSON.stringify(store.rows));
}

function countRuns(read: () => unknown) {
  let runs = 0;
  const stop = autorun(() => {
    read();
    runs++;
  });
  return () => {
    stop();
    return runs - 1;
  };
}

describe("refreshing a list with JSON", () => {
  test("a row with the same id must be updated in place", () => {
    const store = createStore({ id: 1, name: "a" }, { id: 2, name: "b" });
    const [first, second] = store.rows;
    const firstRuns = countRuns(() => first!.name);
    const secondRuns = countRuns(() => second!.name);
    const listRuns = countRuns(() => store.rows.map((row) => row!.id));
    store.load([
      { id: 1, name: "a" },
      { id: 2, name: "c" },
    ]);
    expect(store.rows[0]).toBe(first);
    expect(store.rows[1]).toBe(second);
    expect(second!.name).toBe("c");
    expect([firstRuns(), secondRuns(), listRuns()]).toStrictEqual([0, 1, 0]);
  });
  test("rows that moved must be found by their id", () => {
    const store = createStore(
      { id: 1, name: "a" },
      { id: 2, name: "b" },
      { id: 3, name: "c" }
    );
    const [first, second, third] = store.rows;
    const data = [
      { id: 4, name: "new" },
      { id: 3, name: "c" },
      { id: 1, name: "changed" },
    ];
    store.load(data);
    expect(getJSON(store)).toStrictEqual(data);
    expect(store.rows[1]).toBe(third);
    expect(store.rows[2]).toBe(first);
    expect(store.rows).not.toContain(second);
    expect(second!.name).toBe("b");
  });
  test("nested models and lists must be updated in place", () => {
    const store = createStore({
      id: 1,
      name: "a",
      tag: { name: "x" },
      items: [{ name: "y" }, { name: "z" }],
      words: ["one"],
    });
    const { tag, items, words } = store.rows[0]!;
    const [y] = items!;
    const wordRuns = countRuns(() => words!.length);
    store.load([
      {
        id: 1,
        name: "a",
        tag: { name: "changed" },
        items: [{ name: "y" }, { name: "changed" }],
        words: ["one"],
      },
    ]);
    const [row] = store.rows;
    expect([row!.tag, row!.items, row!.words]).toStrictEqual([
      tag,
      items,
      words,
    ]);
    expect(row!.tag).toBe(tag);
    expect(row!.items![0]).toBe(y);
    expect(tag!.name).toBe("changed");
    expect(items![1].name).toBe("changed");
    expect(wordRuns()).toBe(0);
    const data = [{ id: 1, name: "a", tag: null, words: ["one", "two"] }];
    store.load(data);
    expect(getJSON(store)).toStrictEqual(data);
    expect(row!.words).toBe(words);
    store.load([{ id: 1, name: "a", tag: { name: "new" } }]);
    expect(row!.tag!.name).toBe("new");
    expect(row!.words).toBe(undefined);
  });
  test("without an id only an equal row must be kept", () => {
    const store = types
      .model({ tags: types.array(Tag) })
      .create({ tags: [{ name: "a" }, { name: "b" }] });
    const [first, second] = store.tags;
    store.tags = [{ name: "a" }, { name: "c" }] as any;
    expect(store.tags[0]).toBe(first);
    expect(store.tags[1]).not.toBe(second);
    expect(store.tags[1].name).toBe("c");
    expect(second.name).toBe("b");
  });
  test("without an id an equal row must be kept wherever it moved to", () => {
    const Post = types.model({
      kind: types.string,
      text: types.string,
      tags: types.array(Tag),
    });
    const post = (text: string, tag = "a") => ({
      kind: "post",
      text,
      tags: [{ name: tag }],
    });
    const store = types
      .model({ posts: types.array(Post) })
      .create({ posts: [post("1"), post("2"), post("3")] });
    const [first, second, third] = store.posts;
    store.posts = [post("new"), post("1"), post("2", "b"), post("3")] as any;
    expect(store.posts.slice(1)).toEqual([first, expect.anything(), third]);
    expect(store.posts[1]).toBe(first);
    expect(store.posts[3]).toBe(third);
    // It is found, but it is not equal
    expect(store.posts[2]).not.toBe(second);
    expect(second.tags[0].name).toBe("a");
    expect(store.posts[2].tags[0].name).toBe("b");

    store.posts = [post("3"), post("3"), post("1")] as any;
    expect(store.posts.map((item) => item.text)).toEqual(["3", "3", "1"]);
    // Each row is in the list only once
    expect(new Set(store.posts).size).toBe(3);
    expect(store.posts).toContain(third);
    expect(store.posts[2]).toBe(first);

    // Some servers send one for a row that was deleted
    store.posts = [null, post("1")] as any;
    expect(store.posts.slice()).toEqual([null, first]);
    expect(store.posts[1]).toBe(first);
  });
  test("without an id rows with nothing to tell them apart must be new when they move", () => {
    const Flag = types.model({ done: types.boolean, tag: Tag });
    const store = types.model({ flags: types.array(Flag) }).create({
      flags: ["a", "b", "c"].map((name) => ({ done: true, tag: { name } })),
    });
    const [, second, third] = store.flags;
    store.flags = store.toJS().flags.slice(1) as any;
    expect(store.flags.map((flag) => flag.tag.name)).toEqual(["b", "c"]);
    expect(store.flags).not.toContain(second);
    expect(store.flags).not.toContain(third);
  });
  test("without an id the property that tells the most rows apart must find them", () => {
    const Todo = types.model({ done: types.boolean, title: types.string });
    const todos = [
      { done: true, title: "a" },
      { done: false, title: "b" },
      { done: true, title: "c" },
    ];
    const store = types.model({ todos: types.array(Todo) }).create({ todos });
    const old = store.todos.slice();
    store.todos = [{ done: false, title: "new" }, ...todos];
    old.forEach((todo, index) => {
      expect(store.todos[index + 1]).toBe(todo);
    });
  });
  test("without an id a row must not be compared with every row that has its value", () => {
    const Post = types.model({
      title: types.string,
      meta: types.frozen<{ size: number }>(),
    });
    let reads = 0;
    const large = {
      get size() {
        reads++;
        return -1;
      },
    };
    const store = types.model({ posts: types.array(Post) }).create({
      posts: [
        { title: "a", meta: { size: 0 } },
        { title: "", meta: large },
      ],
    });
    store.posts = Array.from({ length: 50 }, (_, size) => ({
      title: "",
      meta: { size },
    }));
    // Once for the data in its place, and once for the first one with the same title
    expect(reads).toBe(2);
  });
  test("without an id a view with the name of a property must not run to find a row", () => {
    const Post = types.model({ text: types.string, size: types.number }).views({
      get text(): string {
        throw new Error("must not run");
      },
    } as any);
    const store = types
      .model({ posts: types.array(Post) })
      .create({ posts: [1, 2, 3].map((size) => ({ text: "", size })) } as any);
    const [, second, third] = store.posts;
    store.posts = [2, 3].map((size) => ({ text: "", size })) as any;
    expect(store.posts[0]).toBe(second);
    expect(store.posts[1]).toBe(third);
  });
  test("without an id a nested row must be read only once", () => {
    function countLeafReads(depth: number, next: string) {
      let reads = 0;
      let model: any = Tag;
      const leaf = (name: string): any => ({
        get name() {
          reads++;
          return name;
        },
      });
      const nest = (data: any) => {
        for (let level = 0; level < depth; level++) {
          data = { children: [data] };
        }
        return data.children;
      };
      for (let level = 0; level < depth; level++) {
        model = types.model({ children: types.array(model) });
      }
      const store = model.create({ children: nest(leaf("a")) });
      reads = 0;
      store.children = nest(leaf(next));
      return reads;
    }
    expect(countLeafReads(6, "new")).toBeLessThanOrEqual(
      countLeafReads(1, "new")
    );
    // The same data keeps every row
    expect(countLeafReads(6, "a")).toBe(countLeafReads(1, "a"));
  });
  test("without an id a row must stay when its frozen objects are equal", () => {
    const Item = types.model({
      name: types.string,
      meta: types.frozen<object>(),
      tags: types.array(types.frozen<object>()),
      stops: types.array(types.model({ place: types.frozen<object>() })),
    });
    const store = types.model({ items: types.array(Item) }).create({
      items: [],
    });
    const getData = (last = 1): any => [
      {
        name: "a",
        meta: { list: [1, { deep: null }], date: new Date(5) },
        tags: [{ name: "b" }, { name: "c" }],
        stops: [{ place: { city: "d" } }, { place: { city: "e", last } }],
      },
    ];
    store.items = getData();
    const [item] = store.items;
    const [stop] = item.stops;
    const { tags } = item;
    const data = getData();
    store.items = data;
    expect(store.items[0]).toBe(item);
    expect(item.stops[0]).toBe(stop);
    expect(item.tags).toBe(tags);
    // The new objects are the ones in the store, as with any other write
    expect(item.meta).toBe(data[0].meta);
    expect(item.tags[1]).toBe(data[0].tags[1]);
    expect(stop.place).toBe(data[0].stops[0].place);

    // One change anywhere makes a new row, and the old one keeps everything it had
    const changed = getData(2);
    store.items = changed;
    expect(store.items[0]).not.toBe(item);
    expect(store.toJS().items).toStrictEqual(changed);
    expect(item.meta).toBe(data[0].meta);
    expect(item.tags[1]).toBe(data[0].tags[1]);
    expect(stop.place).toBe(data[0].stops[0].place);
  });
  test("a refresh with equal frozen objects must only run what reads them", () => {
    const Item = types.model({ name: types.string, meta: types.frozen() });
    const store = types.model({ items: types.array(Item) }).create({
      items: [{ name: "a", meta: { n: 1 } }],
    });
    let nameRuns = 0;
    let metaRuns = 0;
    const stopName = autorun(() => {
      store.items.map((item) => item.name);
      nameRuns++;
    });
    const stopMeta = autorun(() => {
      store.items.map((item) => item.meta);
      metaRuns++;
    });
    runInAction(() => {
      store.items = [{ name: "a", meta: { n: 1 } }] as any;
    });
    stopName();
    stopMeta();
    expect([nameRuns, metaRuns]).toStrictEqual([1, 2]);
  });
  test("frozen values that are not equal JSON must make a new row", () => {
    class Point {
      constructor(public x: number) {}
    }
    const inside: any = { n: 1 };
    inside.self = { inside };
    const sameInside: any = { n: 1 };
    sameInside.self = { inside: sameInside };
    // Too large to compare, and deep enough to fill the call stack
    const nest = (levels: number) => {
      let value = {};
      for (let level = 0; level < levels; level++) {
        value = { value };
      }
      return value;
    };
    const pairs: [any, any][] = [
      [{ a: 1 }, { a: 2 }],
      [{ a: 1 }, { a: 1, b: 2 }],
      [{ a: undefined }, { b: 1 }],
      [{ a: 1 }, { a: "1" }],
      [{ a: {} }, { a: null }],
      [{ a: null }, { a: {} }],
      [[1], { 0: 1 }],
      [[1, 2], [1]],
      [new Date(1), new Date(2)],
      [new Date(1), {}],
      [new Point(1), new Point(1)],
      [new Map(), new Map()],
      [() => 1, () => 1],
      [inside, sameInside],
      [nest(5000), nest(5000)],
    ];
    const Item = types.model({ value: types.frozen<any>() });
    const Store = types.model({ items: types.array(Item) });
    for (const [before, after] of pairs) {
      const store = Store.create({ items: [{ value: before }] });
      const [item] = store.items;
      store.items = [{ value: after }] as any;
      expect(store.items[0]).not.toBe(item);
      expect(store.items[0].value).toBe(after);
      expect(item.value).toBe(before);
    }
  });
  test("a view that hides a frozen property must not be written", () => {
    const Item: any = types.model({ meta: types.frozen() }).views({
      get meta() {
        return { n: 1 };
      },
    });
    const store: any = types.model({ items: types.array(Item) }).create({
      items: [{ meta: { n: 2 } }],
    });
    store.items = [{ meta: { n: 1 } }];
    expect(store.items[0].meta).toStrictEqual({ n: 1 });
  });
  test("a list hidden by a view or an action must not be compared or written", () => {
    const Item: any = types
      .model({
        first: types.frozen(),
        list: types.array(types.frozen()),
        other: types.array(types.frozen()),
        run: types.array(types.frozen()),
      })
      .views({
        get list() {
          return [{ n: 1 }];
        },
        get other(): any {
          return this.list;
        },
      })
      .actions({ run() {} });
    const store: any = types.model({ items: types.array(Item) }).create({
      items: [{ first: { n: 0 }, list: [], other: [], run: [] }],
    });
    const [item] = store.items;
    const data = [
      { first: { n: 0 }, list: [{ n: 1 }], other: [{ n: 1 }], run: [{ n: 1 }] },
    ];
    store.items = data;
    expect(store.items[0]).toBe(item);
    expect(item.first).toBe(data[0].first);
    expect(item.list).toStrictEqual([{ n: 1 }]);
    expect(typeof item.run).toBe("function");
  });
  test("a view that returns another list must not receive the data it hides", () => {
    const Item: any = types
      .model({
        shown: types.array(types.frozen()),
        hidden: types.array(types.frozen()),
      })
      .views({
        get hidden(): any {
          return this.shown;
        },
      });
    const store: any = types.model({ items: types.array(Item) }).create({
      items: [{ shown: [{ n: 1 }], hidden: [{ n: 1 }] }],
    });
    const data = [{ shown: [{ n: 1 }], hidden: [{ n: 1 }] }];
    store.items = data;
    expect(store.items[0].shown[0]).toBe(data[0].shown[0]);
  });
  test("without an id a constant or a nested model that changed must make a new row", () => {
    const Item = types.model({
      code: types.constant<string>(),
      tag: types.maybeNull(Tag),
    });
    const store = types.model({ items: types.array(Item) }).create({
      items: [{ code: "a", tag: null }],
    });
    const load = (item: any) => {
      const [before] = store.items;
      store.items = [item] as any;
      expect(store.toJS().items).toStrictEqual([item]);
      return store.items[0] === before;
    };
    expect(load({ code: "a", tag: null })).toBe(true);
    expect(load({ code: "b", tag: null })).toBe(false);
    expect(load({ code: "b", tag: { name: "c" } })).toBe(false);
    expect(load({ code: "b", tag: { name: "c" } })).toBe(true);
    expect(load({ code: "b", tag: null })).toBe(false);
  });
  test("a null id must work as no id", () => {
    const store = createStore(
      { id: null, name: "a" },
      { id: null, name: "b" },
      { id: 1, name: "c" }
    );
    const [first, second] = store.rows;
    const data = [
      { id: null, name: "a" },
      { id: null, name: "changed" },
      { id: null, name: "c" },
    ];
    store.load(data);
    expect(getJSON(store)).toStrictEqual(data);
    expect(store.rows[0]).toBe(first);
    expect(store.rows[1]).not.toBe(second);
    expect(second!.name).toBe("b");
  });
  test("an id that is a view must work as no id", () => {
    const Item = types.model({ key: types.number, n: types.number }).views({
      get id() {
        return this.key;
      },
    });
    const store = types.model({ items: types.array(Item) }).create({
      items: [
        { key: 1, n: 1 },
        { key: 2, n: 2 },
      ],
    });
    const [first, second] = store.items;
    store.items = [
      { key: 1, n: 1 },
      { key: 2, n: 3 },
    ] as any;
    expect(store.items[0]).toBe(first);
    expect(store.items[1]).not.toBe(second);
    expect(store.items[1].id).toBe(2);
  });
  test("null rows must stay null", () => {
    const store = createStore({ id: 1, name: "a" }, null, { id: 3, name: "c" });
    const [first] = store.rows;
    store.load([null, { id: 3, name: "c" }, undefined, { id: 1, name: "b" }]);
    expect(store.rows.map((row) => row?.name)).toStrictEqual([
      undefined,
      "c",
      undefined,
      "b",
    ]);
    expect(store.rows[0]).toBe(null);
    expect(store.rows[3]).toBe(first);
  });
  test("an object with a row in each key must work as a list", () => {
    const store = createStore({ id: 1, name: "a" }, { id: 7, name: "b" });
    const [first, second] = store.rows;
    store.load({ 1: { id: 1, name: "a" }, 7: { id: 7, name: "c" } });
    expect(store.rows.slice()).toStrictEqual([first, second]);
    expect(second!.name).toBe("c");
    store.load({});
    expect(store.rows.length).toBe(0);
  });
  test("a list of models that comes as null or undefined must be empty", () => {
    const List: any = types.array(Tag);
    for (const nothing of [null, undefined]) {
      expect(List.create(nothing).length).toBe(0);
      const list = List.create([{ name: "a" }]);
      runInAction(() => list.replace(nothing));
      expect(list.length).toBe(0);
    }
  });
  test("an empty object must empty the list of values of a row that stays", () => {
    const Item = types.model({
      id: types.number,
      words: types.array(types.string),
    });
    const store = types
      .model({ items: types.array(Item) })
      .create({ items: [{ id: 1, words: ["a"] }] });
    const [item] = store.items;
    store.items = [{ id: 1, words: {} }] as any;
    expect(store.items[0]).toBe(item);
    expect(item.words.slice()).toStrictEqual([]);
    store.items = [{ id: 1, words: new Set(["b"]) }] as any;
    expect(item.words.slice()).toStrictEqual(["b"]);
    expect(() => {
      store.items = [{ id: 1, words: { message: "Unauthorized" } }] as any;
    }).toThrow("at /items[0]/words: An object is not a list");
    expect(item.words.slice()).toStrictEqual(["b"]);
  });
  test("an id that repeats must create the second row as any new one", () => {
    const Item = types.model({
      id: types.number,
      words: types.array(types.string),
    });
    const store = types
      .model({ items: types.array(Item) })
      .create({ items: [{ id: 1, words: ["a"] }] });
    // A new row reads an object as an empty list, and one that stays refuses it
    store.items = [
      { id: 1, words: ["b"] },
      { id: 1, words: { c: 1 } },
    ] as any;
    expect(store.toJS().items).toStrictEqual([
      { id: 1, words: ["b"] },
      { id: 1, words: [] },
    ]);
  });
  test("an id that repeats must never repeat a model", () => {
    const store = createStore({ id: 1, name: "a" }, { id: 2, name: "b" });
    const repeated = [
      { id: 1, name: "c" },
      { id: 1, name: "d" },
      { id: 2, name: "b" },
      { id: 2, name: "e" },
    ];
    store.load(repeated);
    expect(getJSON(store)).toStrictEqual(repeated);
    expect(new Set(store.rows).size).toBe(4);
    const moved = [{ id: 3, name: "f" }, ...repeated];
    store.load(moved);
    expect(getJSON(store)).toStrictEqual(moved);
    expect(new Set(store.rows).size).toBe(5);
  });
  test("one row that changes between rows that stay must be the only one to change", () => {
    const store = createStore(
      { id: 1, name: "a" },
      { id: 2, name: "b" },
      { id: null, name: "c" },
      { id: 4, name: "d" }
    );
    const [first, second, third, fourth] = store.rows;
    const listRuns = countRuns(() => store.rows.length);
    store.load([first, { id: 2, name: "x" }, third, fourth]);
    expect(store.rows.slice()).toStrictEqual([first, second, third, fourth]);
    expect(second!.name).toBe("x");
    expect(listRuns()).toBe(0);
    store.load([first, second, { id: 5, name: "e" }, third, fourth]);
    expect(store.rows.map((row) => row!.name).join("")).toBe("axecd");
    const fifth = store.rows[2];
    store.load([second, fifth, first, fourth]);
    expect(store.rows.map((row) => row!.name).join("")).toBe("xead");
    expect([second, fifth, first, fourth]).toStrictEqual(store.rows.slice());
    expect(store.rows[3]).toBe(fourth);
    expect(store.rows[2]).toBe(first);
  });
  test("data for a row that stays must create another row", () => {
    const store = createStore({ id: 1, name: "a" }, { id: 2, name: "b" });
    const [first, second] = store.rows;
    store.load([first, { id: 2, name: "x" }, { id: 1, name: "y" }, second]);
    expect(store.rows.map((row) => row!.name).join("")).toBe("axyb");
    expect(store.rows[0]).toBe(first);
    expect(store.rows[3]).toBe(second);
    expect(new Set(store.rows).size).toBe(4);
  });
  test("a row that comes back twice must be copied once", () => {
    const store = createStore({ id: 1, name: "a" }, { id: 2, name: "b" });
    const [first, second] = store.rows;
    store.load([first, second, first]);
    expect(store.rows.map((row) => row!.name).join("")).toBe("aba");
    expect(store.rows[0]).toBe(first);
    expect(new Set(store.rows).size).toBe(3);
    store.load([second, first, second]);
    expect(store.rows.map((row) => row!.name).join("")).toBe("bab");
    expect(store.rows[0]).toBe(second);
    expect(store.rows[1]).toBe(first);
    expect(new Set(store.rows).size).toBe(3);
  });
  test("a constant that changes must create a new row", () => {
    const Item = types.model({
      id: types.number,
      label: types.constant<string>(),
      child: types.model({ label: types.constant<string>() }),
    });
    const store = types.model({ items: types.array(Item) }).create({
      items: [
        { id: 1, label: "a", child: { label: "a" } },
        { id: 2, label: "b", child: { label: "b" } },
        { id: 3, label: "c", child: { label: "c" } },
      ],
    });
    const third = store.items[2];
    let labels: string[] = [];
    const stop = autorun(() => {
      labels = store.items.map((item) => item.label + item.child.label);
    });
    runInAction(() => {
      store.items = [
        { id: 1, label: "x", child: { label: "a" } },
        { id: 2, label: "b", child: { label: "y" } },
        { id: 3, label: "c", child: { label: "c" } },
      ] as any;
    });
    stop();
    expect(labels).toStrictEqual(["xa", "by", "cc"]);
    expect(store.items[2]).toBe(third);
  });
  test("a view or an action that hides a property must not stop the write", () => {
    const Item = types
      .model({
        id: types.number,
        a: types.number,
        n: types.number,
        m: types.number,
      })
      .views({
        get n() {
          return 42;
        },
      })
      .actions({ m() {} });
    const store = types.model({ items: types.array(Item) }).create({
      items: [
        { id: 1, a: 1, n: 1, m: 1 },
        { id: 2, a: 1, n: 1, m: 1 },
      ],
    });
    store.items = [
      { id: 1, a: 9, n: 3, m: 3 },
      { id: 2, a: 9, n: 3, m: 3 },
    ] as any;
    expect(store.items.map(({ a, n }) => [a, n])).toStrictEqual([
      [9, 42],
      [9, 42],
    ]);
  });
  test("a list filled by an interceptor must have its own models", () => {
    const store = createStore({ id: 1, name: "a" });
    const mirror = createStore();
    intercept(store.rows, (change) => {
      if (change.type === "splice") {
        (mirror.rows as any).replace(change.added);
      }
      return change;
    });
    store.load([{ id: 2, name: "b" }]);
    expect(getJSON(mirror)).toStrictEqual([{ id: 2, name: "b" }]);
    expect(mirror.rows[0]).not.toBe(store.rows[0]);
  });
  test("a frozen value must be replaced without a new row", () => {
    const Item = types.model({
      id: types.number,
      name: types.string,
      meta: types.frozen<{ size: number }>(),
    });
    const store = types
      .model({ items: types.array(Item) })
      .create({ items: [{ id: 1, name: "a", meta: { size: 1 } }] });
    const [item] = store.items;
    const nameRuns = countRuns(() => store.items[0].name);
    const meta = { size: 1 };
    runInAction(() => {
      store.items = [{ id: 1, name: "a", meta }] as any;
    });
    expect(store.items[0]).toBe(item);
    expect(item.meta).toBe(meta);
    expect(nameRuns()).toBe(0);
  });
  test("models of the list must keep their values next to new data", () => {
    const store = createStore(
      { id: 1, name: "a", tag: { name: "x" } },
      { id: 2, name: "b", tag: { name: "y" } }
    );
    const [first, second] = store.rows;
    store.load([second, { id: 1, name: "new" }, first, second]);
    expect(store.rows.map((row) => row!.name)).toStrictEqual([
      "b",
      "new",
      "a",
      "b",
    ]);
    // Counted from the end, both are in their place already. So the first one is a copy.
    expect(store.rows[2]).toBe(first);
    expect(store.rows[3]).toBe(second);
    expect(new Set(store.rows).size).toBe(4);
  });
  test("models can swap places inside the data", () => {
    const store = createStore(
      { id: 1, name: "a", tag: { name: "x" }, items: [{ name: "p" }] },
      { id: 2, name: "b", tag: { name: "y" }, items: [{ name: "q" }] }
    );
    const [first, second] = store.rows;
    store.load([
      { ...second, id: 1 },
      { ...first, id: 2 },
    ]);
    expect(store.rows[0]).toBe(first);
    expect(getJSON(store)).toStrictEqual([
      { id: 1, name: "b", tag: { name: "y" }, items: [{ name: "q" }] },
      { id: 2, name: "a", tag: { name: "x" }, items: [{ name: "p" }] },
    ]);
  });
  test("a partial splice must not touch the rows that it removes", () => {
    const store = createStore({ id: 1, name: "a" }, { id: 2, name: "b" });
    const [first, second] = store.rows;
    const removed = store.rows.splice(0, 1, { id: 1, name: "c" });
    expect(removed).toStrictEqual([first]);
    expect(first!.name).toBe("a");
    expect(store.rows[0]).not.toBe(first);
    expect(store.rows[0]!.name).toBe("c");
    expect(store.rows[1]).toBe(second);
  });
});

describe("writing JSON over one model", () => {
  test("a constant must get its new value", () => {
    const Item = types.model({ id: types.constant<number>(), tag: Tag });
    const store = types
      .model({ item: Item })
      .create({ item: { id: 1, tag: { name: "a" } } });
    const { item } = store;
    const data = { id: 2, tag: { name: "b" } };
    store.item = data as any;
    expect(store.item).toBe(item);
    expect(item.toJS!()).toStrictEqual(data);
  });
  test("a property hidden by a view must be skipped, and an action must refuse it", () => {
    const Hidden = types.model({ a: types.number, n: types.number }).views({
      get n(): any {
        return 42;
      },
    });
    const Refused = types.model({ a: types.number, n: types.number }).actions({
      n(): any {
        return 42;
      },
    });
    const store = types
      .model({ hidden: Hidden, refused: Refused })
      .create({ hidden: { a: 1, n: 1 }, refused: { a: 1, n: 1 } } as any);
    const { hidden, refused } = store;
    store.hidden = { a: 2, n: 2 } as any;
    expect([hidden.a, hidden.n]).toStrictEqual([2, 42]);
    expect(() => {
      store.refused = { a: 2, n: 2 } as any;
    }).toThrow('at /refused: "n" is an action, so it is read only');
    expect([refused.a, refused.n()]).toStrictEqual([1, 42]);
  });
});

describe("a refresh while MobX listens to the row", () => {
  test("a property that MobX removed or made again must get the new data", () => {
    const store = createStore({ id: 1, name: "a" }, { id: 2, name: "b" });
    const [first, second] = store.rows as any[];
    remove(first, "name");
    remove(second, "name");
    set(second, "name", "c");
    store.load([
      { id: 1, name: "a" },
      { id: 2, name: "b" },
    ]);
    expect([first.name, second.name]).toStrictEqual(["a", "b"]);
    expect(store.rows.slice()).toStrictEqual([first, second]);
  });
  test("observe and spy must only hear about what changed", () => {
    const store = createStore(
      { id: 1, name: "a", tag: { name: "x" }, items: [{ name: "y" }] },
      { id: 2, name: "b" }
    );
    const [row] = store.rows;
    const observed: any[] = [];
    observe(row!, ({ name, newValue }: any) => observed.push([name, newValue]));
    const spied: any[] = [];
    const stop = spy((event: any) => {
      if (event.type === "update") {
        spied.push([event.name, event.newValue]);
      }
    });
    store.load([
      { id: 2, name: "b" },
      { id: 1, name: "c", tag: { name: "z" }, items: [{ name: "y" }] },
    ]);
    store.load([{ id: 1, name: "c", tag: null, items: [{ name: "y" }] }]);
    stop();
    expect(store.rows[0]).toBe(row);
    expect(observed).toStrictEqual([
      ["name", "c"],
      [hiddenKey("tag"), null],
    ]);
    expect(spied).toStrictEqual([
      ["name", "c"],
      ["name", "z"],
      [hiddenKey("tag"), null],
    ]);
  });
});

describe("writes that fail", () => {
  test("a list must not change when a row is incomplete", () => {
    const store = createStore(
      { id: 1, name: "a", items: [{ name: "x" }] },
      { id: 2, name: "b", items: [{ name: "y" }] }
    );
    const rows = store.rows.slice();
    const before = getJSON(store);
    expect(() =>
      store.load([
        { id: 1, name: "changed", items: [] },
        { id: 2, name: "changed", items: [{ name: "new" }, {}] },
      ])
    ).toThrow('at /rows[1]/items[1]: Missing data for property "name"');
    expect(getJSON(store)).toStrictEqual(before);
    expect(store.rows.slice()).toStrictEqual(rows);
  });
  test("the body of an error must not empty a list", () => {
    const Page = types.model({
      tags: types.array(Tag),
      words: types.array(types.string),
    });
    const data = { tags: [{ name: "a" }], words: ["b"] };
    const store = types.model({ page: Page }).create({ page: data });
    const body = { message: "Unauthorized" } as any;
    const writes = [
      () => (store.page.tags = body),
      () => (store.page.words = body),
      () => (store.page = { ...data, tags: body } as any),
      () => (store.page = { ...data, words: body } as any),
      () => (store.page.tags as any).replace(body),
      () => Page.create({ ...data, tags: body }),
    ];
    for (const write of writes) {
      expect(write).toThrow();
    }
    expect(store.page.toJS!()).toStrictEqual(data);
  });
  test("a model that is missing must be refused with its path", () => {
    const Item = types.model({ id: types.number, tag: Tag });
    const store = types
      .model({ items: types.array(Item) })
      .create({ items: [{ id: 1, tag: { name: "a" } }] });
    expect(() => {
      store.items = [{ id: 1, tag: null }] as any;
    }).toThrow('at /items[0]: Missing data for property "tag"');
    expect(store.items[0].tag.name).toBe("a");
  });
  test("a null in a row without an id must be refused, even when it is equal", () => {
    const store = types
      .model({ tags: types.array(Tag) })
      .create({ tags: [{ name: "a" }] });
    store.tags[0].name = null as any;
    expect(() => {
      store.tags = [{ name: null }] as any;
    }).toThrow('at /tags[0]: Missing data for property "name"');
  });
  test("a model must not change when what is inside it is incomplete", () => {
    const Address = types.model({ city: types.string, geo: Tag });
    const store = types
      .model({
        user: types.model({ name: types.string, address: Address }),
        users: types.array(types.model({ name: types.string, tag: Tag })),
      })
      .create({
        user: { name: "a", address: { city: "b", geo: { name: "c" } } },
        users: [{ name: "a", tag: { name: "b" } }],
      });
    const before = store.toJS!();
    expect(() => {
      store.user = {
        name: "new",
        address: { city: "new", geo: {} },
      } as any;
    }).toThrow('at /user/address/geo: Missing data for property "name"');
    expect(() => {
      store.users[0] = { name: "new", tag: {} } as any;
    }).toThrow('at /users[0]/tag: Missing data for property "name"');
    expect(store.toJS!()).toStrictEqual(before);
  });
});

describe("writes outside an action", () => {
  function countWarnings(write: () => void) {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    write();
    const { length } = warn.mock.calls;
    warn.mockRestore();
    return length;
  }

  test("MobX must warn once about an observed list", () => {
    const store = createStore({ id: 1, name: "a" });
    const write = (name: string) => () => {
      store.rows = [{ id: 1, name }] as any;
    };
    expect(countWarnings(write("b"))).toBe(0);
    const runs = countRuns(() => store.rows.map((row) => row!.name));
    expect(countWarnings(write("c"))).toBe(1);
    expect(countWarnings(() => store.load([]))).toBe(0);
    expect(runs()).toBe(2);
  });
  test("a reaction must follow an observable array from outside", () => {
    const store = types
      .model({ words: types.array(types.string) })
      .create({ words: [] });
    const outside = observable.array(["a"]);
    const runs = countRuns(() => {
      store.words = outside;
    });
    runInAction(() => outside.push("b"));
    expect(runs()).toBe(1);
    expect(store.words).toStrictEqual(["a", "b"]);
  });
});
