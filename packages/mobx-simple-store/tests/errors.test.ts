import { types } from "../src";

describe("errors", () => {
  test("types.model cannot be created with a non optional type with null initial value", () => {
    expect(() => {
      types.model({ a: types.string }).create({} as any);
    }).toThrow('Missing data for property "a"');
    expect(() => {
      types.model({ a: types.string }).create({ a: null } as any);
    }).toThrow('Missing data for property "a"');
  });
  test("types.model cannot allow non optional values to be assigned to null", () => {
    const store = types
      .model({
        a: types.string,
        b: types.model({}),
        c: types.array(types.string),
      })
      .create({ a: "a", b: {}, c: ["c"] });
    expect(() => {
      store.a = null as any;
    }).not.toThrow();
    expect(() => {
      store.b = null as any;
    }).toThrow(
      "Cannot set undefined data. Try wrapping the model with types.optional or types.maybeNull"
    );
    expect(() => {
      store.c = null as any;
    }).toThrow(
      "Cannot set undefined data. Try wrapping the model with types.optional or types.maybeNull"
    );
  });
  test("incomplete data must not be written over an existing model", () => {
    const Point = types.model({
      x: types.number,
      y: types.number,
      label: types.optional(types.string),
    });
    const store = types
      .model({
        point: Point,
        maybePoint: types.maybeNull(Point),
        points: types.array(Point),
        line: types.model({ start: Point }),
      })
      .create({
        point: { x: 1, y: 1 },
        maybePoint: { x: 1, y: 1 },
        points: [{ x: 1, y: 1 }],
        line: { start: { x: 1, y: 1 } },
      });
    const before = store.toJS!();
    expect(() => {
      store.point = { x: 2 } as any;
    }).toThrow('at /point: Missing data for property "y"');
    expect(() => {
      store.maybePoint = { x: 2, y: null } as any;
    }).toThrow('at /maybePoint: Missing data for property "y"');
    expect(() => {
      store.points[0] = { x: 2 } as any;
    }).toThrow('at /points[0]: Missing data for property "y"');
    expect(() => {
      store.line = { start: { x: 2 } } as any;
    }).toThrow('at /line/start: Missing data for property "y"');
    expect(store.toJS!()).toStrictEqual(before);
    store.point = { x: 2, y: 2 };
    expect(store.point.toJS!()).toStrictEqual({ x: 2, y: 2, label: undefined });
  });
  test("errors must be instances of Error", () => {
    expect.assertions(1);
    try {
      types.model({ a: types.string }).create({} as any);
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
    }
  });
  test("types.array should be validated with it's rules", () => {
    expect(() => {
      types.model({ a: types.array(types.string) });
    }).not.toThrow();
    expect(() => {
      types.model({ a: types.array(types.array(types.boolean)) });
    }).toThrow("types.array cannot have a child types.array");
    expect(() => {
      types.model({
        a: types.array(types.maybeNull(types.array(types.boolean))),
      });
    }).toThrow(
      "types.array cannot have a child types.maybeNull that has a child types.maybeNull or types.array"
    );
    expect(() => {
      types.model({
        a: types.array(types.optional(types.array(types.boolean))),
      });
    }).toThrow(
      "types.array cannot have a child types.optional that has a child types.optional or types.array"
    );
    expect(() => {
      types.model({
        a: types.array(types.optional(types.optional(types.boolean))),
      });
    }).toThrow(
      "types.array cannot have a child types.optional that has a child types.optional or types.array"
    );
    expect(() => {
      types.model({
        a: types.array(types.maybeNull(types.maybeNull(types.boolean))),
      });
    }).toThrow(
      "types.array cannot have a child types.maybeNull that has a child types.maybeNull or types.array"
    );
  });
});
