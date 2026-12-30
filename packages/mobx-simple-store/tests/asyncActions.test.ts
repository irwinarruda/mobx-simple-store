import {
  _resetGlobalState,
  autorun,
  configure,
  flow,
  isFlowCancellationError,
  onReactionError,
} from "mobx";
import { toGenerator, types } from "../src";

const Loader = types
  .model({ page: types.number, loading: types.boolean })
  .actions({
    *load(answer: Promise<number>) {
      this.loading = true;
      try {
        this.page = yield* toGenerator(answer);
        this.loading = false;
        return this.page;
      } finally {
        this.loading = false;
      }
    },
  });

const createLoader = () => Loader.create({ page: 1, loading: false });
const never = new Promise<number>(() => {});

// The types show a plain promise, as `cancel` is only there at runtime
function cancel(promise: Promise<any>) {
  (promise as any).cancel();
  return promise.catch((error) => error);
}

describe("async actions", () => {
  test("every step must be inside the action", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    configure({ enforceActions: "always" });
    const store = createLoader();
    const seen: [number, boolean][] = [];
    const stop = autorun(() => seen.push([store.page, store.loading]));
    expect(await store.load(Promise.resolve(2))).toBe(2);
    stop();
    // The writes of a step are seen together
    expect(seen).toEqual([
      [1, false],
      [1, true],
      [2, false],
    ]);
    expect(warn).not.toHaveBeenCalled();
    configure({ enforceActions: "observed" });
    warn.mockRestore();
  });

  test("starting one must not subscribe who calls it", async () => {
    const store = types
      .model({ page: types.number })
      .actions({
        *next(this: { page: number }, from = this.page) {
          this.page = yield from + 1;
        },
      })
      .create({ page: 1 });
    let runs = 0;
    const stop = autorun(() => {
      runs += 1;
      store.next();
    });
    await Promise.resolve();
    expect(store.page).toBe(2);
    expect(runs).toBe(1);
    stop();
  });

  test("a promise that rejects must throw inside the generator", async () => {
    const store = createLoader();
    const error = new Error("offline");
    await expect(store.load(Promise.reject(error))).rejects.toBe(error);
    expect({ ...store }).toEqual({ page: 1, loading: false });
  });

  test("the generator must be able to catch the error and go on", async () => {
    const store = types
      .model({ message: types.string })
      .actions({
        *load() {
          try {
            yield Promise.reject(new Error("offline"));
          } catch (error) {
            this.message = (error as Error).message;
          }
          this.message += yield "!";
        },
      })
      .create({ message: "" });
    await store.load();
    expect(store.message).toBe("offline!");
  });

  test("cancel must run `finally` and reject with FlowCancellationError", async () => {
    const store = createLoader();
    let answer = (_page: number) => {};
    const loading = store.load(new Promise((resolve) => (answer = resolve)));
    expect(store.loading).toBe(true);
    const cancelled = cancel(loading);
    expect(store.loading).toBe(false);
    expect(isFlowCancellationError(await cancelled)).toBe(true);
    // An answer that arrives later changes nothing
    answer(5);
    await new Promise((resolve) => setTimeout(resolve));
    expect(store.page).toBe(1);
  });

  test("cancel must stop the async actions it waits for, all in one batch", async () => {
    const inner = createLoader();
    const outer = createLoader();
    const loading = outer.load(inner.load(never));
    const seen: [boolean, boolean][] = [];
    const stop = autorun(() => seen.push([outer.loading, inner.loading]));
    expect(isFlowCancellationError(await cancel(loading))).toBe(true);
    stop();
    expect(seen).toEqual([
      [true, true],
      [false, false],
    ]);
  });

  test("cancel must also stop what `finally` waits for", async () => {
    const inner = createLoader();
    const store = types
      .model({})
      .actions({
        *load() {
          try {
            yield never;
          } finally {
            yield inner.load(never);
          }
        },
      })
      .create({});
    await cancel(store.load());
    expect(inner.loading).toBe(false);
  });

  test("cancel must reject with the error of a `finally` that throws", async () => {
    const error = new Error("cleanup failed");
    const store = types
      .model({})
      .actions({
        *load() {
          try {
            yield never;
          } finally {
            this.fail();
          }
        },
        fail() {
          throw error;
        },
      })
      .create({});
    expect(await cancel(store.load())).toBe(error);
  });

  test("a reaction to the last step must still be able to cancel", async () => {
    const store = createLoader();
    const loading = store.load(Promise.resolve(2));
    const stop = autorun(() => {
      if (store.page === 2) {
        (loading as any).cancel();
      }
    });
    const error = await loading.catch((reason) => reason);
    expect(isFlowCancellationError(error)).toBe(true);
    stop();
  });

  test("an error that a reaction lets out must stop the action", async () => {
    const consoleError = jest
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const letOut = onReactionError((error) => {
      throw error;
    });
    const store = createLoader();
    const stop = autorun(() => {
      if (store.page === 2) {
        throw new Error("broken screen");
      }
    });
    await expect(store.load(Promise.resolve(2))).rejects.toThrow(
      "broken screen"
    );
    stop();
    letOut();
    // MobX 6.0 does not run reactions again after an error like this one
    _resetGlobalState();
    consoleError.mockRestore();
  });

  test("cancel must not reach a promise that already answered", async () => {
    const answered = Object.assign(Promise.resolve(1), { cancel: jest.fn() });
    const store = types
      .model({ step: types.number })
      .actions({
        *load() {
          this.step = yield answered;
          yield never;
        },
      })
      .create({ step: 0 });
    const loading = store.load();
    const stop = autorun(() => {
      if (store.step === 1) {
        (loading as any).cancel();
      }
    });
    const error = await loading.catch((reason) => reason);
    expect(isFlowCancellationError(error)).toBe(true);
    expect(answered.cancel).not.toHaveBeenCalled();
    stop();
  });

  test("cancel must accept a promise with another kind of `cancel`", async () => {
    const answer = Object.assign(new Promise<number>(() => {}), {
      cancel: true,
    });
    const error = await cancel(createLoader().load(answer));
    expect(isFlowCancellationError(error)).toBe(true);
  });

  test("an action without a function must fail with the message of MobX", () => {
    const Broken = types.model({}).actions({ load: undefined });
    expect(() => Broken.create({})).toThrow(
      /action'? can only be used on properties with a function value/
    );
  });

  test("cancel must do nothing after the end", async () => {
    const store = createLoader();
    const loading = store.load(Promise.resolve(3));
    await loading;
    expect(await cancel(loading)).toBe(3);
  });

  test("async generators must work", async () => {
    // As a string, because TypeScript would turn it into a normal function here
    const load = new Function(
      `return async function* (answer) {
        this.page = yield await answer;
        return this.page;
      }`
    )();
    const store: any = types
      .model({ page: types.number })
      .actions({ load })
      .create({ page: 1 });
    expect(await store.load(Promise.resolve(4))).toBe(4);
    await expect(store.load(Promise.reject("offline"))).rejects.toBe("offline");
    expect(store.page).toBe(4);
  });

  test("all the stores of a model and of the models that extend it must share one", () => {
    const store = createLoader();
    const extended = Loader.views({}).create({ page: 1, loading: false });
    const composed = types
      .compose(Loader, types.model({ name: types.string }))
      .create({ page: 1, loading: false, name: "" });
    expect(createLoader().load).toBe(store.load);
    expect(extended.load).toBe(store.load);
    expect(composed.load).toBe(store.load);
    // What `isFlow` checks. MobX 6.0 does not export it.
    expect(store.load).toHaveProperty("isMobXFlow", true);
    expect(Object.keys(store)).toEqual(["page", "loading"]);
  });

  test("one with the name of a stored value must stay out of copies", () => {
    const store = types
      .model({ page: types.number, load: types.number })
      .actions({ *load() {} })
      .create({ page: 1, load: 1 });
    expect(Object.keys(store)).toEqual(["page"]);
  });

  test("one store can get a mock without changing the others", async () => {
    const store = createLoader();
    jest.spyOn(store, "load").mockResolvedValue(9);
    expect(await store.load(never)).toBe(9);
    expect(await createLoader().load(Promise.resolve(2))).toBe(2);
  });

  test("a function made with `flow` must work as an action", async () => {
    const store = types
      .model({ page: types.number })
      .actions({
        load: flow(function* (this: any, page: number) {
          this.page = yield page;
        }),
      })
      .create({ page: 1 });
    await store.load(2);
    expect(store.page).toBe(2);
  });
});
