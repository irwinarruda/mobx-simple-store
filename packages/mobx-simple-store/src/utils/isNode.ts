// Every model and list of a store has `toJS`, and plain data does not. `isObservable`
// is not enough, because the data can come from an observable made outside a store.
export function isNode(value: any) {
  return typeof value?.toJS === "function";
}
