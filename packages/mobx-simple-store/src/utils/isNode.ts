// The only hidden key of a store object, with what the object has to remember. See
// `storeProperties` for what is in it.
export const Hidden = Symbol("hidden");

// Every model and list of a store has `toJS`, and plain data does not. `isObservable`
// is not enough, because the data can come from an observable made outside a store.
export function isNode(value: any) {
  // First, because most values are not objects and looking for `toJS` in a number is slow
  if (typeof value !== "object") {
    return false;
  }
  // `cloneDeep` of lodash copies the data of a store object into one with the same
  // functions. That is plain data, and it finds the `null` of the prototype here.
  return typeof value?.toJS === "function" && value[Hidden] !== null;
}
