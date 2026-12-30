import { hiddenKey } from "@utils/hiddenKey";
import { autorun, runInAction } from "mobx";
import { cast, types } from "../src";

const model = types
  .model({
    m: types
      .model({ n: types.number })
      .actions({
        change() {
          this.n = 6;
        },
      })
      .views({
        get tripple() {
          return this.n * 3;
        },
      }),
    mn: types.maybeNull(
      types
        .model({ n: types.number })
        .actions({ change() {} })
        .views({
          get quad() {
            return this.n * 4;
          },
        })
    ),
    mo: types.optional(
      types
        .model({ n: types.number })
        .actions({
          change() {
            this.n += 1;
          },
        })
        .views({
          get quint() {
            return this.n * 5;
          },
        })
    ),
    am: types.array(
      types
        .model({ n: types.number })
        .actions({ change() {} })
        .views({
          get timesSix() {
            return this.n * 6;
          },
        })
    ),
  })
  .actions({
    change() {
      this.m.n = 5;
    },
    assignNew() {
      // Must use cast because of actions
      this.m = cast({ n: 3 });
    },
    nullAssignNew() {
      this.mn = cast({ n: 3 });
    },
    optionalAssignNew() {
      this.mo = cast({ n: 3 });
    },
    arrAssignNew() {
      this.am.push({ n: 1 });
    },
    *asyncAction() {
      this.m.n = 1000;
      yield new Promise((r) => setTimeout(r, 100));
      return true;
    },
  })
  .views({
    get double() {
      return this.m.n * 2;
    },
  });

function createModelData() {
  return {
    m: {
      n: 3,
    },
    am: [],
  };
}

describe("types.model", () => {
  test("types.model must be filled up correctly after created", () => {
    expect(model).toHaveProperty("create");
    const store = model.create(createModelData());
    expect(store).toHaveProperty("m");
    // The internal value that is never used by the user
    expect(store).toHaveProperty(hiddenKey("m"));
    expect(store.m).toHaveProperty("n");
    // Primitive types do not have internal values
    expect(store.m).not.toHaveProperty(hiddenKey("n"));
  });
  test("types.model's actions and views must work", () => {
    const store = model.create(createModelData());
    expect(store.m.n).toBe(3);
    expect(store).toHaveProperty("change");
    expect(store).toHaveProperty("double");
    store.change();
    expect(store.m.n).toBe(5);
    expect(store.double).toBe(10);
  });
  test("types.model's actions and views must work even if assigned a new object", () => {
    const store = model.create(createModelData());
    expect(store.m.n).toBe(3);
    store.assignNew();
    expect(store.m).toHaveProperty("change");
    expect(store.m).toHaveProperty("tripple");
    store.m.change();
    expect(store.m.n).toBe(6);
    expect(store.m.tripple).toBe(18);
  });
  test("types.model's async actions must work", async () => {
    const store = model.create(createModelData());
    expect(await store.asyncAction()).toBeTruthy();
    expect(store.m.n).toBe(1000);
  });
  test("types.maybeNull(types.model) must work after assigned a new object", () => {
    const store = model.create(createModelData());
    expect(store.mn).toBeFalsy();
    store.nullAssignNew();
    expect(store.mn).not.toBeFalsy();
    expect(store.mn).toHaveProperty("n");
    expect(store.mn).toHaveProperty("change");
    expect(store.mn).toHaveProperty("quad");
    expect(store.mn!.n).toBe(3);
  });
  test("types.optional(types.model) must work with default and be assignable", () => {
    const store = model.create(createModelData());
    expect(store.mo).toBeFalsy();
    store.optionalAssignNew();
    expect(store.mo).not.toBeFalsy();
    expect(store.mo).toHaveProperty("n");
    expect(store.mo).toHaveProperty("change");
    expect(store.mo).toHaveProperty("quint");
    expect(store.mo!.n).toBe(3);
  });
  test("swapping two properties must not lose any of them", () => {
    const Point = types.model({ x: types.number }).views({
      get double() {
        return this.x * 2;
      },
    });
    const store = types
      .model({
        start: Point,
        end: types.maybeNull(Point),
        todo: types.array(Point),
        done: types.array(Point),
      })
      .create({
        start: { x: 1 },
        end: { x: 2 },
        todo: [{ x: 3 }],
        done: [{ x: 4 }, { x: 5 }],
      });
    const seen: number[][] = [];
    const dispose = autorun(() => {
      seen.push([store.start.x, store.todo.length]);
    });
    [store.start, store.end] = [store.end!, store.start];
    [store.todo, store.done] = [store.done, store.todo];
    expect(store.toJS!()).toStrictEqual({
      start: { x: 2 },
      end: { x: 1 },
      todo: [{ x: 4 }, { x: 5 }],
      done: [{ x: 3 }],
    });
    dispose();
    expect(seen).toStrictEqual([
      [1, 1],
      [2, 1],
      [2, 2],
    ]);
    store.start.x = 10;
    expect(store.start.double).toBe(20);
    expect(store.end!.x).toBe(1);
  });
  test("plain data must update the model or list that is already there", () => {
    const store = model.create({ ...createModelData(), am: [{ n: 1 }] });
    const { m, am } = store;
    const [item] = am;
    store.m = cast({ n: 7 });
    expect(store.m).toBe(m);
    expect(m.n).toBe(7);
    // A list assigned to itself keeps its models
    store.am = am;
    expect(store.am[0]).toBe(item);
    store.am = cast([{ n: 2 }]);
    expect(store.am).toBe(am);
    expect(am[0].n).toBe(2);
  });
  test("a model can move in the same write that replaces it", () => {
    const Car = types.model({ name: types.string });
    const store = types
      .model({
        history: types.model({
          current: Car,
          previous: types.maybeNull(Car),
          past: types.array(Car),
        }),
      })
      .create({ history: { current: { name: "a" }, past: [] } });
    const { history } = store;
    store.history = cast({
      current: { name: "b" },
      previous: history.current,
      past: [history.current],
    });
    expect(history.toJS!()).toStrictEqual({
      current: { name: "b" },
      previous: { name: "a" },
      past: [{ name: "a" }],
    });
  });
  test("a model that holds null must not be lost when it is copied", () => {
    const Car = types.model({ name: types.string });
    const store = types
      .model({ first: Car, second: Car, cars: types.array(Car) })
      .create({
        first: { name: "a" },
        second: { name: "b" },
        cars: [{ name: "a" }, { name: "b" }],
      });
    store.first.name = null as any;
    store.cars[0].name = null as any;
    [store.first, store.second] = [store.second, store.first];
    [store.cars[0], store.cars[1]] = [store.cars[1], store.cars[0]];
    expect(store.toJS!()).toStrictEqual({
      first: { name: "b" },
      second: { name: null },
      cars: [{ name: "b" }, { name: null }],
    });
    const Other = types.model({ title: types.string });
    expect(() => {
      store.first = Other.create({ title: "c" }) as any;
    }).toThrow('at /first: Missing data for property "name"');
  });
  test("copies made inside a reaction must keep following the original", () => {
    const Car = types.model({
      name: types.string,
      tags: types.array(types.string),
    });
    const store = types
      .model({
        index: types.number,
        cars: types.array(Car),
        draft: types.maybeNull(Car),
        tags: types.array(types.string),
      })
      .create({
        index: 0,
        cars: [
          { name: "a", tags: [] },
          { name: "b", tags: [] },
        ],
        tags: [],
      });
    let runs = 0;
    const dispose = autorun(() => {
      runs++;
      store.draft = store.cars[store.index];
      store.tags = store.cars[store.index].tags;
    });
    runInAction(() => (store.index = 1));
    runInAction(() => (store.cars[1].name = "c"));
    runInAction(() => store.cars[1].tags.push("new"));
    dispose();
    expect(store.draft!.toJS!()).toStrictEqual({ name: "c", tags: ["new"] });
    expect(store.tags).toStrictEqual(["new"]);
    expect(runs).toBe(4);
  });
  test("a model can refer to itself with a getter", () => {
    const Folder = types.model({
      name: types.string,
      get folders(): any {
        return types.optional(types.array(Folder));
      },
    });
    const data = { name: "a", folders: [{ name: "b", folders: undefined }] };
    const store = Folder.create(data as any);
    expect(store.toJS!()).toStrictEqual(data);
    expect(Object.keys(store).sort()).toStrictEqual(["folders", "name"]);
  });
  test("types.frozen must keep the object and only observe its replacement", () => {
    const first = { user: { name: "a" } };
    const second = { user: { name: "c" } };
    const store = types
      .model({
        data: types.frozen<typeof first>(),
        nullable: types.maybeNull(types.frozen<typeof first>()),
      })
      .create({ data: first, nullable: first });
    const names: (string | undefined)[] = [];
    const stop = autorun(() => {
      names.push(store.data.user.name, store.nullable?.user.name);
    });
    expect(store.data).toBe(first);
    expect(store.nullable).toBe(first);
    store.data.user.name = "b";
    expect(names).toStrictEqual(["a", "a"]);
    store.data = second;
    expect(names).toStrictEqual(["a", "a", "c", "b"]);
    store.nullable = null;
    expect(names).toStrictEqual(["a", "a", "c", "b", "c", undefined]);
    expect(store.toJS!().data).toBe(second);
    stop();
  });
  test("data from types.frozen must be written as plain data", () => {
    const Point = types.model({ x: types.number });
    const store = types
      .model({
        point: Point,
        points: types.array(Point),
        cache: types.frozen<any>(),
      })
      .create({
        point: { x: 1 },
        points: [{ x: 1 }],
        cache: { point: { x: 2 }, points: [{ x: 3 }] },
      });
    const { point, points } = store;
    const [first] = points;
    store.point = store.cache.point;
    points[0] = store.cache.point;
    expect(store.point).toBe(point);
    expect(points[0]).toBe(first);
    expect([point.x, first.x]).toStrictEqual([2, 2]);
    store.points = store.cache.points;
    expect(store.points).toBe(points);
    expect(points[0].x).toBe(3);
  });
  test("null must stay null", () => {
    const Point = types.model({ x: types.number });
    const store = types
      .model({
        point: types.maybeNull(Point),
        points: types.maybeNull(types.array(Point)),
        list: types.array(types.maybeNull(Point)),
        missing: types.maybeNull(Point),
      })
      .create({ point: null, points: null, list: [null, undefined] });
    const empty = {
      point: null,
      points: null,
      list: [null, undefined],
      missing: undefined,
    };
    expect(store.toJS!()).toStrictEqual(empty);
    store.point = { x: 1 };
    store.points = cast([{ x: 1 }]);
    store.list[0] = { x: 1 };
    store.point = null;
    store.points = null;
    store.list[0] = null;
    expect(store.toJS!()).toStrictEqual(empty);
  });
  test("views that take arguments must work and be reactive", () => {
    const store = types
      .model({ items: types.array(types.model({ id: types.number })) })
      .views({
        byId(id: number) {
          return this.items.find((item) => item.id === id);
        },
        get hasSecond() {
          return !!this.byId(2);
        },
      })
      .create({ items: [{ id: 1 }] });
    const seen: boolean[] = [];
    const dispose = autorun(() => {
      seen.push(store.hasSecond);
    });
    expect(store.byId(1)).toBe(store.items[0]);
    expect(Object.keys(store)).toStrictEqual(["items"]);
    runInAction(() => store.items.push({ id: 2 }));
    dispose();
    expect(seen).toStrictEqual([false, true]);
  });
  test("a view that replaces an action must be reactive", () => {
    const store = types
      .model({ n: types.number })
      .actions({
        isOver(limit: number) {
          return this.n < limit;
        },
      })
      .views({
        isOver(limit: number) {
          return this.n > limit;
        },
      })
      .create({ n: 1 });
    const seen: boolean[] = [];
    const dispose = autorun(() => {
      seen.push(store.isOver(2));
    });
    runInAction(() => (store.n = 3));
    dispose();
    expect(seen).toStrictEqual([false, true]);
  });
  test("types.array(types.model) must work after pushed a new object", () => {
    const store = model.create(createModelData());
    expect(store.am).toHaveLength(0);
    store.arrAssignNew();
    expect(store.am).toHaveLength(1);
    expect(store.am[0]).toHaveProperty("n");
    expect(store.am[0]).toHaveProperty("change");
    expect(store.am[0]).toHaveProperty("timesSix");
    expect(store.am[0].n).toBe(1);
  });
  test("the views of a model must be read once, by its first store", () => {
    const reads: string[] = [];
    function spy<T extends object>(name: string, views: T) {
      return new Proxy(views, {
        ownKeys(target) {
          reads.push(name);
          return Reflect.ownKeys(target);
        },
      });
    }
    const Named = types.model({ name: types.string }).views(
      spy("named", {
        get size(): number {
          return (this as any).name.length;
        },
      })
    );
    const Car = types
      .compose(Named, types.model({ year: types.number }))
      .views(spy("car", { wheels: () => 4 }))
      .actions({ any() {} });
    expect(reads).toStrictEqual([]);
    expect(Car.create({ name: "a", year: 1 }).size).toBe(1);
    expect(Car.create({ name: "bc", year: 2 }).size).toBe(2);
    expect(reads).toStrictEqual(["named", "car"]);
  });
  test("a model that already has a store can still be extended", () => {
    const Base = types.model({ n: types.number }).views({
      get double() {
        return this.n * 2;
      },
    });
    const base = Base.create({ n: 1 });
    const Extended = Base.views({
      get triple() {
        return this.n * 3;
      },
    }).actions({
      add() {
        this.n += 1;
      },
    });
    const extended = Extended.create({ n: 1 });
    extended.add();
    expect(extended.toJS!({ includeViews: true })).toStrictEqual({
      n: 2,
      double: 4,
      triple: 6,
    });
    for (const store of [base, Base.create({ n: 1 })]) {
      expect(store).not.toHaveProperty("add");
      expect(store.toJS!({ includeViews: true })).toStrictEqual({
        n: 1,
        double: 2,
      });
    }
  });
  test("the last block with a view must win, also in types.compose", () => {
    const First = types.model({ n: types.number }).views({
      get label() {
        return `first ${this.n}`;
      },
    });
    const Second = First.views({
      get label() {
        return `second ${this.n}`;
      },
    });
    const composed = types.compose(Second, First);
    expect(First.create({ n: 1 }).label).toBe("first 1");
    expect(Second.create({ n: 1 }).label).toBe("second 1");
    expect(composed.create({ n: 1 }).label).toBe("first 1");
    expect(types.compose(First, Second).create({ n: 1 }).label).toBe(
      "second 1"
    );
  });
  test("a first store that fails must not break the next one", () => {
    const Point = types
      .model({ x: types.number, y: types.number })
      .views({
        get sum() {
          return this.x + this.y;
        },
      })
      .actions({
        move() {
          this.x += 1;
        },
      });
    expect(() => Point.create({ x: 1 } as any)).toThrow(
      'Missing data for property "y"'
    );
    const store = Point.create({ x: 1, y: 2 });
    store.move();
    expect(store.sum).toBe(4);
    expect(store.toJS!()).toStrictEqual({ x: 2, y: 2 });
  });
});
