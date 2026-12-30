import {
  type CreatedModel,
  cast,
  type ParseJSON,
  type ParseModel,
  toGenerator,
  types,
} from "../src";

// ts-jest also checks the types here: a wrong type or an unused `@ts-expect-error` fails the test
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

function expectType<_T extends true>() {}

describe("actions and views", () => {
  test("functions of the same block can use each other in any order", async () => {
    const store = types
      .model({ n: types.number })
      .views({
        get quadruple() {
          return this.double * 2;
        },
        get double() {
          return this.n * 2;
        },
      })
      .actions({
        first() {
          return this.last(1) + this.quadruple;
        },
        *load(amount: number) {
          this.last(amount);
          return yield* toGenerator(Promise.resolve(this.n));
        },
        async loadTwice() {
          return (await this.load(1)) + (await this.load(1));
        },
        last(amount: number) {
          this.n += amount;
          return this.n;
        },
      })
      .create({ n: 1 });
    expect(store.first()).toBe(10);
    expect(await store.loadTwice()).toBe(7);
    expectType<Equal<ReturnType<typeof store.first>, number>>();
    expectType<Equal<typeof store.load, (amount: number) => Promise<number>>>();
    types.model({ n: types.number }).actions({
      wrong() {
        // @ts-expect-error
        this.missing;
        // @ts-expect-error
        this.right("1");
      },
      right(amount: number) {
        this.n = amount;
      },
    });
  });
  test("a getter can give `this` to a function that takes a store", () => {
    const Car = types.model({ name: types.string }).views({
      get upper() {
        return this.name.toUpperCase();
      },
    });
    const getTitle = (car: ParseModel<typeof Car>) => `Car ${car.upper}`;
    const getSize = (store: { toJS?: () => any }) =>
      Object.keys(store.toJS!()).length;
    const car = Car.views({
      get title() {
        return getTitle(this);
      },
      get size() {
        return getSize(this);
      },
    }).create({ name: "Fusca" });
    expect(car.title).toBe("Car FUSCA");
    expect(car.size).toBe(1);
    expectType<Equal<typeof car.title, string>>();
    expectType<Equal<typeof car.size, number>>();
  });
  test("a getter must keep its types next to a function that uses `this`", () => {
    const Row = types.model({ price: types.number });
    const store = types
      .model({ rows: types.array(Row) })
      .views({
        get expensive() {
          return this.above(1).map((row) => row.price);
        },
        above(price: number) {
          return this.rows.filter((row) => row.price > price);
        },
        get total() {
          return this.expensive.reduce((sum, price) => sum + price, 0);
        },
        get size() {
          return this.rows.length;
        },
      })
      .create({ rows: [{ price: 1 }, { price: 2 }, { price: 3 }] });
    expect(store.total).toBe(5);
    expectType<Equal<typeof store.expensive, number[]>>();
    expectType<Equal<typeof store.total, number>>();
    expectType<Equal<typeof store.size, number>>();
    // @ts-expect-error
    expect(() => types.model({}).views(undefined).create({})).not.toThrow();
  });
  test("models created from the same base must not change each other", () => {
    const Base = types.model({ n: types.number });
    const A = Base.actions({
      save(value: number) {
        this.n = value;
      },
    });
    const B = Base.views({
      get double() {
        return this.n * 2;
      },
    }).actions({
      save(first: number, second: number) {
        this.n = first + second;
      },
    });
    const a = A.create({ n: 0 });
    const b = B.create({ n: 0 });
    a.save(1);
    b.save(1, 2);
    expect(a.n).toBe(1);
    expect(b.n).toBe(3);
    expect(a).not.toHaveProperty("double");
    expect(Base.create({ n: 0 })).not.toHaveProperty("save");
  });
  test("a repeated function must have the type of the last one", () => {
    const Named = types.model({ n: types.number }).actions({
      set(value: string) {
        this.n = Number(value);
      },
    });
    const Numbered = types.model({ m: types.number }).actions({
      set(value: number) {
        this.m = value;
      },
    });
    const store = types.compose(Named, Numbered).create({ n: 0, m: 0 });
    store.set(1);
    // @ts-expect-error
    store.set("1");
    expectType<Equal<typeof store.set, (value: number) => void>>();
  });
  test("toJS must need no `!`, except where plain JSON can be assigned", () => {
    const Point = types.model({ x: types.number });
    const Circle = Point.views({
      get double() {
        return this.x * 2;
      },
      copy() {
        return this.toJS();
      },
    });
    const store = types
      .model({ point: Point, circle: Circle, circles: types.array(Circle) })
      .create({ point: { x: 1 }, circle: { x: 2 }, circles: [{ x: 3 }] });
    store.point = { x: 4 };
    store.circles = store.circles.filter((circle) => circle.x > 1);
    expect(store.toJS().point.x).toBe(4);
    expect(store.circle.toJS({ includeViews: true }).double).toBe(4);
    expect(store.circles[0].toJS().x).toBe(3);
    expect(store.circle.copy()).toStrictEqual({ x: 2 });
    const created: CreatedModel<typeof Point> = Point.create({ x: 5 });
    expect(created.toJS()).toStrictEqual({ x: 5 });
    // @ts-expect-error
    expect(store.point.toJS()).toStrictEqual({ x: 4 });
    store.circles = [];
    // @ts-expect-error
    expect(store.circles.toJS()).toStrictEqual([]);
  });
  test("toJS must include the views of every block", () => {
    const store = types
      .model({ n: types.number })
      .views({
        get double() {
          return this.n * 2;
        },
      })
      .actions({ any() {} })
      .views({
        get triple() {
          return this.n * 3;
        },
      })
      .create({ n: 1 });
    const json = store.toJS!({ includeViews: true });
    expect(json).toStrictEqual({ n: 1, double: 2, triple: 3 });
    expectType<Equal<typeof json.triple, number>>();
  });
  test("compose must update the fields of every model", () => {
    const Named = types.model({ name: types.string }).actions({
      _hydrate(data: any) {
        this.name = data.name;
      },
    });
    const Parent = types.model({
      child: types.compose(types.model({ n: types.number }), Named),
    });
    const store = Parent.create({ child: { n: 1, name: "a" } });
    (store as any).child = { n: 2, name: "b" };
    expect(store.toJS!()).toStrictEqual({ child: { n: 2, name: "b" } });
  });
  test("returned values must have the type of the runtime value", async () => {
    const store = types
      .model({ n: types.number })
      .actions({
        parse(json: string) {
          return JSON.parse(json);
        },
        // biome-ignore lint/correctness/useYield: an action can be a generator that never waits
        *load() {
          return Promise.resolve("a");
        },
        generic<T>(value: T) {
          return value;
        },
      })
      .create({ n: 1 });
    expect(store.parse('{"a":1}').a).toBe(1);
    expect(await store.load().then((value) => value.length)).toBe(1);
    expectType<Equal<typeof store.load, () => Promise<string>>>();
    expect(store.generic("a").length).toBe(1);
  });
  test("toGenerator must take anything with a `then`", async () => {
    const query: PromiseLike<number> = {
      // biome-ignore lint/suspicious/noThenProperty: a query builder is an object like this
      then: (resolve) => Promise.resolve(3).then(resolve),
    };
    const store = types
      .model({ n: types.number })
      .actions({
        *load() {
          this.n = yield* toGenerator(query);
          return this.n;
        },
      })
      .create({ n: 1 });
    expect(await store.load()).toBe(3);
  });
  test("a generic function must be able to create a list", () => {
    function createList<T extends { id: number }>() {
      return types.model({ items: types.array(types.frozen<T>()) }).actions({
        add(item: T) {
          this.items.push(item);
          return this.items.find((other) => other.id === item.id);
        },
      });
    }
    const store = createList<{ id: number; name: string }>().create({
      items: [],
    });
    expect(store.add({ id: 1, name: "a" })!.name).toBe("a");
  });
  test("compose must ignore a custom toJS in the types too", () => {
    const Custom = types.model({ n: types.number }).actions({
      toJS() {
        return "custom";
      },
      load<T>(value: T) {
        return value;
      },
    });
    const store = types
      .compose(types.model({ m: types.number }), Custom)
      .create({ n: 1, m: 2 });
    const json = store.toJS!();
    expect(json).toStrictEqual({ n: 1, m: 2 });
    expectType<Equal<typeof json.n, number>>();
    expect(store.load("a").length).toBe(1);
    // @ts-expect-error
    expect(json.toUpperCase).toBe(undefined);
  });
  test("a custom toJS must keep its own type", async () => {
    const Model = types.model({ n: types.number });
    const store = Model.actions({
      toJS() {
        return "custom";
      },
    }).create({ n: 1 });
    expectType<Equal<ReturnType<typeof store.toJS>, "custom">>();
    expect(store.toJS()).toBe("custom");
    const loader = Model.actions({
      *toJS() {
        return yield* toGenerator(Promise.resolve("later"));
      },
    }).create({ n: 1 });
    expectType<Equal<ReturnType<typeof loader.toJS>, Promise<string>>>();
    expect(await loader.toJS()).toBe("later");
  });
  test("a custom toJS can use `this`", () => {
    const Child = types.model({ id: types.number }).actions({
      toJS() {
        return { key: this.getKey() };
      },
      getKey() {
        return `item-${this.id}`;
      },
    });
    const store = types.model({ child: Child }).create({ child: { id: 1 } });
    expectType<Equal<ReturnType<typeof store.child.toJS>, { key: string }>>();
    expect(store.child.toJS()).toStrictEqual({ key: "item-1" });
  });
  test("a model inside types.optional and types.maybeNull must work", () => {
    const Child = types.model({ n: types.number }).actions({
      set(n: number) {
        this.n = n;
      },
    });
    const store = types
      .model({ child: types.maybeNull(types.optional(types.optional(Child))) })
      .create({ child: { n: 1 } });
    store.child!.set(2);
    expect(store.child!.n).toBe(2);
  });
  test("compose must work with any number of models", () => {
    const One = types.model({ n1: types.number });
    const Two = types.model({ n2: types.maybeNull(types.string) });
    const store = types
      .compose(One, Two, One, One, One, One, types.model({ n7: types.boolean }))
      .create({ n1: 1, n7: true });
    expect(store.toJS!()).toStrictEqual({ n1: 1, n2: undefined, n7: true });
  });
  test("a model can hold itself through a getter", () => {
    const Folder = types
      .model({
        id: types.number,
        get children() {
          return types.array(Folder);
        },
        get shortcut() {
          return types.maybeNull(Folder);
        },
      })
      .views({
        get count(): number {
          return this.children.reduce((sum, child) => sum + child.count, 1);
        },
      })
      .actions({
        rename(id: number) {
          this.id = id;
        },
      });
    const child = { id: 2, children: [{ id: 3, children: [] }] };
    const folder = Folder.create({ id: 1, children: [child] });
    folder.children[0].children[0].rename(4);
    folder.children.push({ id: 5, children: [] });
    folder.shortcut = cast({ id: 6, children: [] });
    expect(folder.count).toBe(4);
    expect(folder.shortcut?.shortcut?.count).toBe(undefined);
    expect(folder.toJS!().children[0].children[0].id).toBe(4);
    expectType<Equal<(typeof folder.children)[number]["id"], number>>();
    folder.children = [];
    expect(folder.count).toBe(1);
    expect(() => {
      // @ts-expect-error
      Folder.create({ id: 1, children: [{ id: 2 }] });
    }).toThrow('/children[0]: Missing data for property "children"');
  });
  test("cast must check the JSON against the place that receives it", () => {
    const Item = types
      .model({ id: types.number, tags: types.array(types.string) })
      .views({
        get key() {
          return `item-${this.id}`;
        },
      });
    const store = types
      .model({ item: types.maybeNull(Item), items: types.array(Item) })
      .create({ items: [] });
    store.item = cast({ id: 1, tags: ["a"] });
    store.items = cast([{ id: 2, tags: [] }]);
    store.items = cast([...store.items, { id: 3, tags: [] }]);
    store.items = cast(store.items.filter((item) => item.id > 2));
    expect(store.item?.key).toBe("item-1");
    expect(store.items.map((item) => item.key)).toStrictEqual(["item-3"]);
    store.items = cast(
      store.items.map((item) => (item.id === 3 ? { id: 4, tags: [] } : item))
    );
    expect(store.items[0].key).toBe("item-4");
    store.items = store.items.map((item) =>
      item.id === 4 ? cast<any>({ id: 5, tags: [] }) : item
    );
    expect(store.items[0].key).toBe("item-5");
    store.items = cast(JSON.parse("[]"));
    store.item = cast(null);
    expect(store.toJS()).toStrictEqual({ item: null, items: [] });
    // @ts-expect-error
    store.item = cast({ id: "1", tags: [] });
    // @ts-expect-error
    store.item = cast({ id: 1, tags: [], other: 1 });
    expect(() => {
      // @ts-expect-error
      store.items = cast([{ tags: [] }]);
    }).toThrow("Missing data");
  });
  test("cast must not take a model with a `length` and a `push` for a list", () => {
    const Router = types
      .model({ path: types.string })
      .views({
        get length() {
          return this.path.length;
        },
      })
      .actions({
        push(path: string) {
          this.path = path;
        },
      });
    const store = types
      .model({ router: Router })
      .create({ router: { path: "/" } });
    store.router = cast({ path: "/cars" });
    expect(store.router.path).toBe("/cars");
  });
  test("cast must check nothing when it cannot know the JSON", () => {
    const Child = types.model({ n: types.number }).actions({
      toJS() {
        return "custom";
      },
    });
    const store = types.model({ child: Child }).create({ child: { n: 1 } });
    store.child = cast({ n: 2 });
    expect(store.child.n).toBe(2);
    const Dated = types.model({ n: types.number }).actions({
      toJS(options?: { utc: boolean }) {
        return options?.utc ? "utc" : "local";
      },
    });
    const parent = types.model({ dated: Dated }).create({ dated: { n: 1 } });
    parent.dated = cast({ n: 2 });
    expect(parent.dated.n).toBe(2);
    const loose = cast({ n: 1 });
    expect(loose.missing).toBe(undefined);
  });
});

describe("types.array arguments", () => {
  const Item = types.model({ id: types.number }).actions({ select() {} });
  const Store = types.model({
    unions: types.array(types.stringOrNumber),
    literals: types.array(types.frozen<"a" | "b">()),
    nullables: types.array(types.maybeNull(types.string)),
    nullableList: types.maybeNull(types.array(types.maybeNull(types.string))),
    optionalList: types.optional(types.array(types.optional(types.number))),
    items: types.array(Item),
    nullableItems: types.maybeNull(types.array(types.maybeNull(Item))),
  });

  test("push must accept every value of the child type", () => {
    const store = Store.create({
      unions: ["a", 1],
      literals: ["a"],
      nullables: [null],
      nullableList: [],
      optionalList: [],
      items: [],
      nullableItems: [],
    });
    store.unions.push("b", 2);
    store.literals.push("b");
    store.nullables.push("a", null, undefined);
    store.nullableList!.push("a", null);
    store.optionalList!.push(1, undefined);
    store.items.push({ id: 1 });
    store.items.push(store.items[0]);
    store.nullableItems!.push({ id: 1 }, null);
    // @ts-expect-error
    store.literals.push("c");
    // @ts-expect-error
    store.optionalList!.push(null);
    expect(store.unions).toStrictEqual(["a", 1, "b", 2]);
    expect(store.items).toHaveLength(2);
    expectType<Equal<(typeof store.unions)[number], string | number>>();
    expectType<
      Equal<(typeof store.nullables)[number], string | null | undefined>
    >();
  });
  test("the methods that MobX adds to a list must have types", () => {
    const store = types
      .model({ items: types.array(Item) })
      .create({ items: [{ id: 1 }, { id: 2 }] });
    expect(store.items.remove!(store.items[0])).toBe(true);
    store.items.replace!([{ id: 3 }, store.items[0]]);
    expect(store.items.map((item) => item.id)).toStrictEqual([3, 2]);
    // @ts-expect-error
    store.items.replace!([{ id: "a" }]);
    store.items.clear!();
    expect(store.items).toHaveLength(0);
  });
  test("ParseJSON and ParseModel must agree with the store", () => {
    const json: ParseJSON<typeof Store> = {
      unions: [1, "a"],
      literals: [],
      nullables: [],
      items: [{ id: 1 }],
    };
    const store: ParseModel<typeof Store> = Store.create(json);
    store.items[0].select();
    expectType<Equal<(typeof json.items)[number]["id"], number>>();
    expect(store.items[0].id).toBe(1);
  });
  test("ParseJSON must be plain JSON, with `?` in what can be missing", () => {
    const Child = types.model({
      id: types.number,
      any: types.frozen<any>(),
      note: types.maybeNull(types.string),
    });
    const Parent = types
      .model({ child: Child, list: types.optional(types.array(Child)) })
      .views({
        get count() {
          return this.list?.length;
        },
      });
    type ChildJSON = { id: number; any: any; note?: string | null };
    type ParentJSON = { child: ChildJSON; list?: ChildJSON[] };
    expectType<Equal<ParseJSON<typeof Parent>, ParentJSON>>();
    expectType<
      Equal<ParseJSON<typeof Parent, true>["count"], number | undefined>
    >();
    const json: ParentJSON = { child: { id: 1, any: 2 } };
    expect(Parent.create(json).child.id).toBe(1);
  });
  test("a property written as a getter must be writable", () => {
    const Tagged = types.model({
      get tags() {
        return types.array(types.string);
      },
    });
    const json: ParseJSON<typeof Tagged> = { tags: [] };
    json.tags = ["a"];
    const store = Tagged.create(json);
    store.tags = ["b"];
    expect(store.toJS!()).toStrictEqual({ tags: ["b"] });
  });
});
