import { $mobx, extendObservable } from "mobx";

// MobX keeps an administration in the `$mobx` key of each observable object: a map with
// its observables, and who listens to the object as a whole. The class is not exported,
// but every observable object has one, and its constructor takes the map. So MobX works
// with the observables that a store object already has, instead of making others.
// The arguments of the constructor are the same from MobX 6.0.1 to 7.1.9.
const administration = (extendObservable({}, {}) as any)[$mobx];
const Administration = administration.constructor;

// How MobX observes a key that it adds to the object. The oldest versions keep a function
// for it and need it as an argument. Later ones have a default.
const defaultObserver = Object.values(administration).find(
  (value) => typeof value === "function"
);

export function createAdministration(
  store: object,
  properties: { key: string; getObservable(store: object): any }[],
  // How the object reads and writes the names it does not show
  hiddenAccessors: PropertyDescriptorMap
) {
  const observables = new Map<string, any>();
  for (const property of properties) {
    observables.set(property.key, property.getObservable(store));
  }
  // `set` of MobX only writes to the names that the object itself has. `Reflect` does not
  // throw for an object closed with `Object.freeze`, so MobX can still observe it.
  for (const name of Object.keys(hiddenAccessors)) {
    if (!Object.getOwnPropertyDescriptor(store, name)) {
      Reflect.defineProperty(store, name, hiddenAccessors[name]);
    }
  }
  return new Administration(
    store,
    observables,
    "ObservableObject",
    defaultObserver
  );
}
