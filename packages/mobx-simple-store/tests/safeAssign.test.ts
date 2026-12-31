import { autorun, runInAction } from "mobx";
import { safeAssign, types } from "../src";

const Row = types
  .model({ id: types.string, price: types.maybeNull(types.number) })
  .views({
    get double() {
      return (this.price ?? 0) * 2;
    },
    times(count: number) {
      return (this.price ?? 0) * count;
    },
  })
  .actions({
    setPrice(price: number) {
      this.price = price;
    },
  });

const Pair = types.model({ a: Row, b: Row, rows: types.array(Row) });

function createPair() {
  return Pair.create({
    a: { id: "a", price: 1 },
    b: { id: "b", price: 2 },
    rows: [
      { id: "c", price: 3 },
      { id: "d", price: 4 },
    ],
  });
}

describe("safeAssign with a store object", () => {
  test("the copy must have the views, the actions and toJS", () => {
    const row = Row.create({ id: "a", price: 5 });
    const copy = safeAssign({}, row, { note: 1 });
    expect(copy.note).toBe(1);
    expect(copy.double).toBe(10);
    expect(copy.times(3)).toBe(15);
    expect(copy.toJS!()).toEqual({ id: "a", price: 5 });
    expect(Object.keys(copy)).toEqual(["id", "price", "note"]);
  });

  test("the copy must read and write the data of the store", () => {
    const row = Row.create({ id: "a", price: 5 });
    const copy = safeAssign({}, row);
    const seen: number[] = [];
    const stop = autorun(() => seen.push(copy.double));
    row.setPrice(6);
    copy.setPrice(7);
    stop();
    expect(seen).toEqual([10, 12, 14]);
    expect(row.price).toBe(7);
  });

  test("swapping two models through copies must not lose any of them", () => {
    const pair = createPair();
    runInAction(() => {
      const a = safeAssign({}, pair.a);
      const b = safeAssign({}, pair.b);
      pair.a = b;
      pair.b = a;
      const [c, d] = pair.rows.map((row) => safeAssign({}, row));
      pair.rows[0] = d;
      pair.rows[1] = c;
    });
    expect(pair.toJS!()).toEqual({
      a: { id: "b", price: 2 },
      b: { id: "a", price: 1 },
      rows: [
        { id: "d", price: 4 },
        { id: "c", price: 3 },
      ],
    });
  });

  test("a copy that holds null can be written to a store", () => {
    const pair = createPair();
    runInAction(() => {
      pair.a.id = null as any;
      pair.b = safeAssign({}, pair.a);
    });
    expect(pair.b.toJS!()).toEqual({ id: null, price: 1 });
  });

  test("what comes after the store must replace its functions", () => {
    const copy = safeAssign({}, Row.create({ id: "a", price: 5 }), {
      double: 1,
      times: () => 2,
      setPrice: () => 3,
      toJS: () => 4,
    }) as any;
    expect(copy.double).toBe(1);
    expect(copy.times()).toBe(2);
    expect(copy.setPrice()).toBe(3);
    expect(copy.toJS()).toBe(4);
  });

  test("a copy can be copied, and nothing else must come with it", () => {
    class Target {}
    const row = Row.create({ id: "a", price: 5 });
    const copy = safeAssign(new Target(), safeAssign({}, row));
    expect(copy.double).toBe(10);
    expect(copy.constructor).toBe(Target);
    expect(Object.getOwnPropertyNames(copy)).not.toContain("hasOwnProperty");
  });

  test("a function of the model with the name of one of every object must be copied", () => {
    const store = types
      .model({ name: types.string })
      .views({
        toString() {
          return this.name;
        },
      })
      .create({ name: "a" });
    const copy = safeAssign({}, store);
    expect(`${store} ${copy}`).toBe("a a");
    expect(Object.getOwnPropertyNames(copy)).not.toContain("valueOf");
  });
});
