import { autorun, isObservableMap, runInAction } from "mobx";
import { cast, type ParseJSON, types } from "../src";

const User = types
  .model({ name: types.string })
  .views({
    get label() {
      return this.name.toUpperCase();
    },
  })
  .actions({
    rename(name: string) {
      this.name = name;
    },
  });

const Directory = types.model({ users: types.map(User) });

describe("types.map", () => {
  test("rejects keys that cannot round trip in a JSON object", () => {
    const Counts = types.model({ counts: types.map(types.number) });
    const store = Counts.create({ counts: { "1": 2 } });
    expect(() => store.counts.set(1 as any, 3)).toThrow(/keys must be strings/);
    expect(() => Counts.create({ counts: new Map([[1, 3]]) as any })).toThrow(
      /keys must be strings/
    );
    expect(() => Counts.create({ counts: [] as any })).toThrow(/keyed object/);
    expect(store.toJS()).toEqual({ counts: { "1": 2 } });
  });

  test("observes inserts, updates and deletes and returns a plain keyed object", () => {
    const Counts = types.model({ counts: types.map(types.number) });
    const store = Counts.create({ counts: {} });
    expect(isObservableMap(store.counts)).toBe(true);
    const seen: Record<string, number>[] = [];
    const stop = autorun(() => {
      seen.push(store.toJS().counts);
    });
    runInAction(() => store.counts.set("count", 1));
    runInAction(() => store.counts.set("count", 2));
    runInAction(() => store.counts.delete("count"));
    stop();
    expect(seen).toEqual([{}, { count: 1 }, { count: 2 }, {}]);
    store.counts.set("__proto__", 3);
    expect(Object.keys(store.toJS().counts)).toEqual(["__proto__"]);
    expect(Reflect.get(store.toJS().counts, "__proto__")).toBe(3);
  });

  test("turns plain data into models and includes views only when asked", () => {
    const store = Directory.create({ users: { one: { name: "Ana" } } });
    const one = store.users.get("one")!;
    store.users.set("one", { name: "Bea" });
    expect(store.users.get("one")).toBe(one);
    expect(one.label).toBe("BEA");
    store.users.set("two", { name: "Jo" });
    store.users.get("two")!.rename("Lee");
    const snapshot: ParseJSON<typeof Directory> = store.toJS();
    expect(snapshot).toEqual({
      users: { one: { name: "Bea" }, two: { name: "Lee" } },
    });
    expect(store.toJS({ includeViews: true }).users.one.label).toBe("BEA");
    expect(Directory.create(snapshot).users.get("two")!.label).toBe("LEE");
  });

  test("refreshes by key without a partial write on invalid data", () => {
    const store = Directory.create({
      users: { one: { name: "Ana" }, old: { name: "Removed" } },
    });
    const map = store.users;
    const one = map.get("one");
    expect(() => {
      store.users = cast({ one: { name: "Bea" }, invalid: {} } as any);
    }).toThrow(/invalid.*name/);
    expect(one?.name).toBe("Ana");
    expect(map.has("old")).toBe(true);
    store.users = cast({ one: { name: "Bea" }, two: { name: "Jo" } });
    expect(store.users).toBe(map);
    expect(map.get("one")).toBe(one);
    expect(one?.name).toBe("Bea");
    expect(map.has("old")).toBe(false);
    expect(map.get("two")!.label).toBe("JO");
  });

  test("supports maps in lists, lists in maps and optional values", () => {
    const Groups = types.model({
      groups: types.array(types.map(types.maybeNull(User))),
      lists: types.map(types.array(types.number)),
      more: types.maybeNull(types.map(User)),
    });
    const store = Groups.create({ groups: [], lists: { a: [1] }, more: null });
    store.groups.push({ a: { name: "Ana" }, b: null });
    store.groups[0].get("a")!.rename("Bea");
    store.lists.get("a")!.push(2);
    store.more = cast({ x: { name: "Jo" } });
    expect(store.toJS()).toEqual({
      groups: [{ a: { name: "Bea" }, b: null }],
      lists: { a: [1, 2] },
      more: { x: { name: "Jo" } },
    });
    expect(store.more?.get("x")?.label).toBe("JO");
  });

  test("converts entries supplied by merge and replace, including nested maps", () => {
    const Catalog = types.model({ sections: types.map(types.map(User)) });
    const catalog = Catalog.create({ sections: {} });
    catalog.sections.merge({ old: { first: { name: "Ana" } } });
    expect(catalog.sections.get("old")!.get("first")!.label).toBe("ANA");
    catalog.sections.replace({ current: { next: { name: "Bo" } } });
    expect(catalog.sections.has("old")).toBe(false);
    expect(
      catalog.toJS({ includeViews: true }).sections.current.next.label
    ).toBe("BO");
  });

  test("does not share models between stores", () => {
    const first = Directory.create({ users: { one: { name: "Ana" } } });
    const second = Directory.create({ users: {} });
    second.users.set("copy", first.users.get("one")!);
    second.users.get("copy")!.rename("Bea");
    expect(first.users.get("one")!.name).toBe("Ana");
  });
});
