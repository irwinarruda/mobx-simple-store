import { createStore, types } from "../src";

describe("createStore", () => {
  const model = types.model({ count: types.number });
  const globals = globalThis as unknown as {
    window?: Record<string, unknown>;
  };

  afterEach(() => {
    delete globals.window;
  });

  test("must create the store in the first call and keep it", () => {
    const useStore = createStore({ model, initialData: { count: 1 } });
    const store = useStore();
    store.count = 2;
    expect(useStore()).toBe(store);
    expect(useStore().count).toBe(2);
  });
  test("must put the store in the window only when it has a name", () => {
    globals.window = {};
    createStore({ model, initialData: { count: 1 } })();
    expect(globals.window).toStrictEqual({});
    const store = createStore({
      model,
      initialData: { count: 1 },
      windowPropertyName: "counter",
    })();
    expect(globals.window.counter).toBe(store);
  });
  test("must work without a window, as on a server", () => {
    const useStore = createStore({
      model,
      initialData: { count: 1 },
      windowPropertyName: "counter",
    });
    expect(useStore().count).toBe(1);
  });
  test("errors must start at the name of the store", () => {
    const useStore = createStore({
      model,
      initialData: {} as any,
      windowPropertyName: "counter",
    });
    expect(useStore).toThrow("Error at counter: Missing data");
  });
});
