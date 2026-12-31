import * as mobx from "mobx";
import {
  $mobx,
  autorun,
  configure,
  entries,
  extendObservable,
  get,
  getAtom,
  getDependencyTree,
  has,
  intercept,
  isAction,
  isComputedProp,
  isObservable,
  isObservableArray,
  isObservableObject,
  isObservableProp,
  keys,
  toJS as mobxToJS,
  observable,
  observe,
  onBecomeObserved,
  runInAction,
  set,
  spy,
} from "mobx";
import { cast, toGenerator, types } from "../src";
import { hiddenKey } from "../src/utils/hiddenKey";

const Wheel = types.model({ size: types.number });
const Car = types
  .model({
    id: types.constant<string>(),
    wheels: types.array(Wheel),
    name: types.string,
    engine: types.model({ power: types.number }),
    spare: types.maybeNull(Wheel),
    price: types.number,
    extra: types.string as any,
    raw: types.frozen<{ a: number }>(),
  })
  .views({
    get double() {
      return this.price * 2;
    },
    set double(value: number) {
      this.price = value / 2;
    },
    get half() {
      return this.price / 2;
    },
    times(amount: number) {
      return this.price * amount;
    },
  })
  .actions({
    setPrice(price: number) {
      this.price = price;
    },
    *load() {
      this.price = yield* toGenerator(Promise.resolve(7));
    },
  });

const createData = () => ({
  id: "one",
  wheels: [{ size: 1 }, { size: 2 }],
  name: "a",
  engine: { power: 10 },
  spare: null,
  price: 3,
  extra: { list: [1], when: new Date(0) },
  raw: { a: 1 },
});
const propertyNames = Object.keys(createData());

// Everything is read by a reaction, which starts and stops before the test
function createReadCar() {
  const car = Car.create(createData());
  autorun(() => JSON.stringify([car, car.double]))();
  return car;
}

function createObservedCar() {
  const car = Car.create(createData());
  const stop = autorun(() => JSON.stringify([car, car.double]));
  running.push(stop);
  return car;
}

const running: (() => void)[] = [];
let warn: jest.SpyInstance;

beforeEach(() => {
  warn = jest.spyOn(console, "warn").mockImplementation();
});
afterEach(() => {
  for (const stop of running.splice(0)) {
    stop();
  }
  configure({ enforceActions: "observed", observableRequiresReaction: false });
  warn.mockRestore();
});

describe.each([
  ["before anything observes it", () => Car.create(createData())],
  ["after a reaction observed it", createReadCar],
  ["while a reaction observes it", createObservedCar],
])("a store object is a normal MobX object %s", (_, createCar) => {
  test("the functions that ask what it is", () => {
    expect(isObservable(createCar())).toBe(true);
    expect(isObservableObject(createCar())).toBe(true);
    expect(isObservableProp(createCar(), "price")).toBe(true);
    expect(isObservableProp(createCar(), "raw")).toBe(true);
    expect(isObservableProp(createCar(), "id")).toBe(false);
    expect(isComputedProp(createCar(), "double")).toBe(true);
    expect(isAction(createCar().setPrice)).toBe(true);
    // The oldest MobX 6 does not export it
    const isFlow = (mobx as any).isFlow ?? (() => true);
    expect(isFlow(createCar().load)).toBe(true);
    expect(isObservableArray(createCar().wheels)).toBe(true);
    expect(isObservable(createCar().engine)).toBe(true);
    expect(isObservable(createCar().extra.list)).toBe(true);
    expect(isObservable(createCar().raw)).toBe(false);
    expect($mobx in createCar()).toBe(true);
  });
  test("observe on the object", () => {
    const car = createCar();
    const changes: any[] = [];
    const stop = observe(car, ({ object, type, name, ...change }: any) => {
      expect(object).toBe(car);
      changes.push([type, name, change.oldValue, change.newValue]);
    });
    car.setPrice(4);
    car.setPrice(4);
    car.id = "two";
    stop();
    car.setPrice(5);
    expect(changes).toStrictEqual([["update", "price", 3, 4]]);
  });
  test("observe on a property and on a view", () => {
    const car = createCar();
    const changes: number[] = [];
    observe(car, "price", ({ newValue }) => changes.push(newValue));
    observe(car, "double", ({ newValue }) => changes.push(newValue));
    car.setPrice(4);
    expect(changes.sort()).toStrictEqual([4, 8]);
  });
  test("intercept on the object and on a property", () => {
    const car = createCar();
    intercept(car, (change: any) => {
      expect(change.object).toBe(car);
      return change.newValue < 0 ? null : change;
    });
    intercept(car, "price", (change) => {
      change.newValue += 1;
      return change;
    });
    car.setPrice(-1);
    expect(car.price).toBe(3);
    car.setPrice(10);
    expect([car.price, car.double]).toStrictEqual([11, 22]);
  });
  test("getAtom", () => {
    const car = createCar();
    let runs = 0;
    running.push(
      autorun(() => {
        runs++;
        (getAtom(car, "price") as any).reportObserved();
      })
    );
    car.setPrice(4);
    expect(runs).toBe(2);
  });
  test("mobx toJS", () => {
    const car = createCar();
    const json = mobxToJS(car);
    expect(json).toStrictEqual(createData());
    json.engine.power = 0;
    json.wheels[0].size = 0;
    expect(car.toJS!()).toStrictEqual(createData());
  });
  test("get, has, set, keys and entries", () => {
    const car = createCar();
    expect(get(car, "price")).toBe(3);
    expect(has(car, "price")).toBe(true);
    expect(has(car, "nothing")).toBe(false);
    expect(keys(car)).toEqual(expect.arrayContaining(["price", "raw"]));
    expect(entries(car)).toContainEqual(["price", 3]);
    set(car, { price: 5, name: "b" });
    expect([car.price, car.name, car.double]).toStrictEqual([5, "b", 10]);
    set(car, "other", 1);
    expect((car as any).other).toBe(1);
  });
  test("set on a view must go to its setter, or fail without one", () => {
    const car = createCar();
    set(car, { price: 3, double: 20 });
    expect([car.price, car.double]).toStrictEqual([10, 20]);
    expect(() => set(car, "half", 1)).toThrow("computed value");
    car.setPrice(4);
    expect([car.double, car.half]).toStrictEqual([8, 2]);
    expect(Object.keys(car)).toStrictEqual(propertyNames);
  });
  test("extendObservable must keep what MobX knows about the object", () => {
    const car = createCar();
    extendObservable(car, { color: "red" });
    const changes: any[] = [];
    observe(car, ({ name }: any) => changes.push(name));
    observe(car, "price", ({ newValue }) => changes.push(newValue));
    set(car, "color", "blue");
    running.push(spy(() => {}));
    car.setPrice(4);
    car.engine = types.model({ power: types.number }).create({ power: 5 });
    expect(car.toJS!()).toStrictEqual({
      ...createData(),
      price: 4,
      engine: { power: 5 },
    });
    expect((car as any).color).toBe("blue");
    expect(changes).toStrictEqual(["color", 4, "price", hiddenKey("engine")]);
    intercept(car, () => null);
    car.setPrice(5);
    expect(car.price).toBe(4);
  });
  test("extendObservable can add a view, an action and an object", () => {
    const car = createCar();
    const extended = extendObservable(car, {
      get triple(): number {
        return car.price * 3;
      },
      raise() {
        car.price++;
      },
      place: { street: "a" },
    });
    const seen: any[] = [];
    running.push(
      autorun(() => seen.push([extended.triple, extended.place.street]))
    );
    runInAction(() => extended.raise());
    runInAction(() => (extended.place.street = "b"));
    expect(seen).toStrictEqual([
      [9, "a"],
      [12, "a"],
      [12, "b"],
    ]);
  });
  test("must tell MobX about each write of null, also over null", () => {
    const car = createCar();
    const names: string[] = [];
    intercept(car, (change) => {
      names.push(String(change.name));
      return change;
    });
    car.spare = null;
    expect(names).toStrictEqual([hiddenKey("spare")]);
  });
  test("set with plain data must not leave it in the place of a list", () => {
    const car = createCar();
    const { wheels } = car;
    try {
      set(car, { wheels: [{ size: 5 }] });
      expect(car.toJS!().wheels).toStrictEqual([{ size: 5 }]);
    } catch {
      // MobX 6.0 throws, because it only writes to the names it knows
      expect(car.toJS!()).toStrictEqual(createData());
    }
    expect(car.wheels).toBe(wheels);
  });
  test("it keeps its data and the order of its properties", () => {
    const car = createCar();
    const { wheels, engine } = car;
    const json = JSON.stringify(car);
    expect(json).toBe(JSON.stringify(createData()));
    expect(isObservable(car)).toBe(true);
    expect(Object.keys(car)).toStrictEqual(propertyNames);
    expect(Object.keys({ ...car })).toStrictEqual(propertyNames);
    expect(JSON.stringify(car)).toBe(json);
    expect(car.wheels).toBe(wheels);
    expect(car.engine).toBe(engine);
  });
  test("models and lists must still parse data after MobX asks for it", () => {
    const car = createCar();
    const { wheels, engine } = car;
    observe(car, () => {});
    car.wheels = cast([{ size: 5 }]);
    car.engine = cast({ power: 6 });
    car.spare = cast({ size: 7 });
    expect(car.wheels).toBe(wheels);
    expect(car.engine).toBe(engine);
    expect(car.wheels[0].toJS!()).toStrictEqual({ size: 5 });
    expect(car.spare!.toJS!()).toStrictEqual({ size: 7 });
    expect(() => {
      car.engine = null as any;
    }).toThrow("Cannot set undefined data");
    expect(() => {
      car.engine = {} as any;
    }).toThrow('at /engine: Missing data for property "power"');
    [car.spare, car.wheels[0]] = [car.wheels[0], car.spare!];
    expect([car.spare!.size, car.wheels[0].size]).toStrictEqual([5, 7]);
    car.spare = null;
    expect(car.toJS!()).toStrictEqual({
      ...createData(),
      wheels: [{ size: 7 }],
      engine: { power: 6 },
    });
  });
  test("a reaction must run once for each change, before and after MobX asks for the object", async () => {
    const car = createCar();
    const seen: any[] = [];
    const read = () =>
      seen.push([car.price, car.double, car.engine.power, car.wheels.length]);
    running.push(autorun(read));
    expect(isObservable(car)).toBe(true);
    running.push(autorun(read));
    seen.length = 0;
    car.setPrice(1);
    expect(seen.splice(0)).toStrictEqual(Array(2).fill([1, 2, 10, 2]));
    car.price = 2;
    expect(seen.splice(0)).toStrictEqual(Array(2).fill([2, 4, 10, 2]));
    car.double = 6;
    expect(seen.splice(0)).toStrictEqual(Array(2).fill([3, 6, 10, 2]));
    runInAction(() => {
      car.engine = cast({ power: 1 });
      car.wheels = cast([]);
    });
    expect(seen.splice(0)).toStrictEqual(Array(2).fill([3, 6, 1, 0]));
    await car.load();
    expect(seen.splice(0)).toStrictEqual(Array(2).fill([7, 14, 1, 0]));
  });
  test("MobX can ask for the object inside a reaction", () => {
    const car = createCar();
    const seen: any[] = [];
    running.push(
      autorun(() => {
        seen.push([car.price, isObservable(car), car.engine.power]);
      })
    );
    car.setPrice(4);
    car.engine = cast({ power: 5 });
    expect(seen).toStrictEqual([
      [3, true, 10],
      [4, true, 10],
      [4, true, 5],
    ]);
  });
  test("spy must see the writes", () => {
    const car = createCar();
    const events: any[] = [];
    const stop = spy((event: any) => {
      if (event.object === car && event.name === "price") {
        events.push([event.type, event.oldValue, event.newValue]);
      }
    });
    car.setPrice(4);
    stop();
    car.setPrice(5);
    expect(events).toContainEqual(["update", 3, 4]);
    expect(car.price).toBe(5);
  });
  test("MobX must warn about a read outside a reaction when it was asked to", () => {
    const car = createCar();
    configure({ observableRequiresReaction: true });
    expect(car.price).toBe(3);
    expect(warn).toHaveBeenCalledTimes(1);
    car.setPrice(4);
    expect(car.toJS!().price).toBe(4);
    expect(warn).toHaveBeenCalledTimes(1);
  });
  test("MobX must warn about a write outside an action when it was asked to", () => {
    const car = createCar();
    configure({ enforceActions: "always" });
    runInAction(() => (car.price = 4));
    expect(warn).not.toHaveBeenCalled();
    car.price = 5;
    expect(warn).toHaveBeenCalled();
    expect(car.price).toBe(5);
  });
  test("the hidden name of a model or a list", () => {
    const car = createCar() as any;
    expect(car[hiddenKey("engine")]).toBe(car.engine);
    expect(isObservable(car)).toBe(true);
    expect(car[hiddenKey("engine")]).toBe(car.engine);
    expect(car[hiddenKey("wheels")]).toBe(car.wheels);
    expect(hiddenKey("price") in car).toBe(false);
    expect(Object.keys(car)).toStrictEqual(propertyNames);
  });
});

describe("a store object", () => {
  test("must have nothing of its own but its properties", () => {
    const [first, second] = [createData(), createData()].map((data) =>
      Car.create(data)
    );
    expect(Object.getOwnPropertyNames(first)).toStrictEqual(propertyNames);
    for (const name of propertyNames.slice(1)) {
      const { get, set } = Object.getOwnPropertyDescriptor(first, name)!;
      expect(get).toEqual(expect.any(Function));
      expect(Object.getOwnPropertyDescriptor(second, name)).toMatchObject({
        get,
        set,
      });
    }
    // A constant is a value like in any other object
    expect(Object.getOwnPropertyDescriptor(first, "id")!.value).toBe("one");
    expect(first.load).toBe(second.load);
    expect(first.toJS).toBe(second.toJS);
    expect(first.wheels.toJS).toBe(second.wheels.toJS);
  });
  test("must use the same observables before and after MobX asks for it", () => {
    const car = Car.create(createData());
    const stop = autorun(() => {
      car.price;
      (getAtom(car, "price") as any).reportObserved();
    });
    // One dependency: what the property read and what MobX found are the same
    const { dependencies } = getDependencyTree((stop as any)[$mobx]);
    expect(dependencies).toHaveLength(1);
    stop();
  });
  test("must warn about a write that a reaction observes, outside an action", () => {
    const car = Car.create(createData());
    car.price = 4;
    expect(warn).not.toHaveBeenCalled();
    running.push(autorun(() => car.price));
    car.price = 5;
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0].join(" ")).toContain("price");
  });
  test.each([
    ["before", () => Car.create(createData())],
    ["after", createReadCar],
  ])("must tell when it is observed, %s a first reaction", (_, createCar) => {
    const car = createCar();
    const events: string[] = [];
    onBecomeObserved(car, "price", () => events.push("price"));
    onBecomeObserved(car, "double", () => events.push("double"));
    autorun(() => car.double)();
    expect(events.sort()).toStrictEqual(["double", "price"]);
  });
  test("must tell MobX what a reaction reads", () => {
    const car = Car.create(createData());
    const stop = autorun(() => car.double);
    const [view] = getDependencyTree((stop as any)[$mobx]).dependencies!;
    expect(view.name).toBe("double");
    expect(view.dependencies!.map(({ name }) => name)).toStrictEqual(["price"]);
    stop();
  });
  test("can be put inside another observable without a copy", () => {
    const car = Car.create(createData());
    const box = observable({ car });
    expect(box.car).toBe(car);
    let price = 0;
    running.push(autorun(() => (price = box.car.price)));
    car.setPrice(9);
    expect(price).toBe(9);
  });
  test("objects of the same model must not share anything", () => {
    const [first, second] = [createData(), createData()].map((data) =>
      Car.create(data)
    );
    observe(first, () => {});
    running.push(autorun(() => second.double));
    first.setPrice(1);
    second.setPrice(2);
    expect([first.double, second.double]).toStrictEqual([2, 4]);
    expect(first.setPrice).toBe(second.setPrice);
    expect(isObservable(Object.getPrototypeOf(first))).toBe(false);
  });
  test("a view must be computed once inside an action", () => {
    let runs = 0;
    const store = types
      .model({ n: types.number })
      .views({
        get double() {
          runs++;
          return this.n * 2;
        },
      })
      .create({ n: 1 });
    runInAction(() => [store.double, store.double, store.double]);
    expect(runs).toBe(1);
  });
  test("a property can have the name of a view, of an action or of a member of Object", () => {
    const store = types
      .model({
        a: types.string,
        b: types.string,
        c: Wheel,
        constructor: types.string,
      })
      .views({
        get a(): any {
          return "view";
        },
        get c(): any {
          return "view";
        },
      })
      .actions({
        b(): any {
          return "action";
        },
      })
      .create({ a: "1", b: "2", c: { size: 1 }, constructor: "3" }) as any;
    const read = () => [store.a, store.b(), store.c, store.constructor];
    expect(read()).toStrictEqual(["view", "action", "view", "3"]);
    expect(isObservable(store)).toBe(true);
    expect(read()).toStrictEqual(["view", "action", "view", "3"]);
    expect(Object.keys(store)).toStrictEqual(["constructor"]);
  });
  test("an action must stay when the data of its model has the same name", () => {
    const Child = types.model({ name: types.string }).actions({
      name(): any {
        return "action";
      },
    });
    const store = types
      .model({ child: Child })
      .create({ child: { name: "1" } } as any) as any;
    expect(() => {
      store.child = { name: "2" };
    }).toThrow("read only");
    expect(store.child.name()).toBe("action");
  });
  test.each([
    ["an action that is undefined", Wheel.actions({ wrong: undefined })],
    ["a view that is a value", Wheel.views({ wrong: 5 })],
    ["a view with only a setter", Wheel.views({ set wrong(_: any) {} })],
  ])("must not accept %s", (_, model) => {
    expect(() => model.create({ size: 1 })).toThrow(
      '"wrong" must be a function or a getter'
    );
  });
  test("a view can have a symbol as its name", () => {
    const list = types
      .model({ values: types.array(types.number) })
      .views({
        *[Symbol.iterator]() {
          yield* this.values;
        },
        get [Symbol.toStringTag]() {
          return `List of ${this.values.length}`;
        },
      })
      .create({ values: [1, 2] });
    expect([...list]).toStrictEqual([1, 2]);
    expect(String(list)).toBe("[object List of 2]");
    expect(Object.getOwnPropertySymbols({ ...list })).toHaveLength(0);
  });
  test("an object made around it must not change its views", () => {
    const car = Car.create(createData());
    const around = Object.create(car, { price: { value: 50 } });
    expect([around.double, car.double]).toStrictEqual([6, 6]);
    const other = Car.create(createData());
    const proxy = new Proxy(other, {
      get: (target, name, self) =>
        name === "price" ? 50 : Reflect.get(target, name, self),
    });
    expect([proxy.double, other.double]).toStrictEqual([6, 6]);
    const changes: number[] = [];
    observe(proxy, ({ object, newValue }: any) => {
      expect(object).toBe(other);
      changes.push(newValue);
    });
    other.setPrice(4);
    proxy.setPrice(5);
    expect(changes).toStrictEqual([4, 5]);
  });
  test.each([
    ["freeze", (store: any) => Object.freeze(store)],
    ["seal", (store: any) => Object.seal(store)],
    ["preventExtensions", (store: any) => Object.preventExtensions(store)],
  ])("MobX must work with it after Object.%s", (_, close) => {
    const car = close(Car.create(createData()));
    expect(observable({ car }).car).toBe(car);
    expect(mobxToJS(car)).toStrictEqual(createData());
    const changes: number[] = [];
    observe(car, ({ newValue }: any) => changes.push(newValue));
    running.push(spy(() => {}));
    car.setPrice(4);
    expect(changes).toStrictEqual([4]);
    expect(car.double).toBe(8);
  });
  test("a list must keep its place when MobX makes it without a Proxy", () => {
    // Only MobX 6 has the option
    configure({ useProxies: "never" } as any);
    const car = Car.create(createData());
    configure({ useProxies: "always" } as any);
    const { wheels } = car;
    car.wheels = cast([{ size: 5 }]);
    expect(car.wheels).toBe(wheels);
    expect(car.toJS!().wheels).toStrictEqual([{ size: 5 }]);
  });
  test("a clone made by another library must be plain data for a store", () => {
    const Garage = types.model({ car: Car, cars: types.array(Car) });
    const garage = Garage.create({ car: createData(), cars: [createData()] });
    const { car } = garage;
    const [first] = garage.cars;
    // As `cloneDeep` of lodash does it: the same prototype, and the data of the object
    const cloneCar = () =>
      Object.assign(Object.create(Object.getPrototypeOf(car)), {
        ...createData(),
        price: 9,
      });
    garage.car = cloneCar();
    garage.cars[0] = cloneCar();
    expect(garage.car).toBe(car);
    expect(garage.cars[0]).toBe(first);
    expect([car.double, first.double]).toStrictEqual([18, 18]);
  });
  test("a view with a setter must work before MobX asks for the object", () => {
    const car = Car.create(createData());
    car.double = 8;
    expect([car.price, car.double]).toStrictEqual([4, 8]);
  });
  test("a function can be replaced, as in a test", () => {
    const car = Car.create(createData());
    car.times = () => 1;
    car.setPrice = () => {};
    car.setPrice(9);
    expect([car.times(5), car.price]).toStrictEqual([1, 3]);
    expect(Car.create(createData()).times(5)).toBe(15);
    jest.spyOn(car, "double", "get").mockReturnValue(1);
    expect(isObservable(car)).toBe(true);
    expect(car.double).toBe(1);
  });
  test("a store must count as a plain object", () => {
    const store = types
      .model({ name: types.string, size: types.number })
      .views({
        get label() {
          return this.name;
        },
      })
      .actions({ clear() {} })
      .create({ name: "a", size: 1 });
    // axios, redux and others ask it this way, and write `[object Object]` if it is not
    const prototype = Object.getPrototypeOf(store);
    expect(Object.getPrototypeOf(prototype)).toBeNull();
    expect(`${store}`).toBe("[object Object]");
    expect(store.valueOf()).toBe(store);
    // biome-ignore lint/suspicious/noPrototypeBuiltins: it has to be there
    expect(store.hasOwnProperty("name")).toBe(true);
    expect(store.constructor).toBe(Object);
    expect(store).toStrictEqual({ name: "a", size: 1 });
    // Nothing of it is visible
    const names: string[] = [];
    for (const name in store) {
      names.push(name);
    }
    expect(names).toStrictEqual(["name", "size"]);
  });
  test("a store with its own toJSON must not count as a plain object", () => {
    const store = types
      .model({ name: types.string, secret: types.string })
      .views({
        toJSON() {
          return { name: this.name };
        },
      })
      .create({ name: "a", secret: "b" });
    const prototype = Object.getPrototypeOf(store);
    // axios would send the secret. Now it calls `toJSON`, as `JSON.stringify` does.
    expect(Object.getPrototypeOf(prototype)).toBe(Object.prototype);
    expect(JSON.stringify(store)).toBe('{"name":"a"}');
  });
  test("only a read outside of actions and observers must be logged by MobX", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const Garage = types
      .model({ cars: types.array(types.model({ id: types.number })) })
      .actions({
        load(ids: number[]) {
          this.cars = ids.map((id) => ({ id }));
          this.cars = this.cars.filter((car) => car.id > 1);
        },
      });
    const garage = Garage.create({ cars: [{ id: 1 }, { id: 2 }] });
    const [, car] = garage.cars;
    configure({ observableRequiresReaction: true });
    const stop = autorun(() => garage.cars.map((item) => item.id));
    garage.load([2, 3]);
    garage.toJS();
    garage.cars.toJS!();
    stop();
    const count = () =>
      warn.mock.calls.filter(([text]) => /reactive context/.test(text)).length;
    // `garage.cars` in this test
    expect(count()).toBe(1);
    car.id;
    expect(count()).toBe(2);
    warn.mockRestore();
  });
});
