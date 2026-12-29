// Every model and list of a store has `toJS`, and plain data does not. `isObservable`
// is not enough, because MobX also makes the data inside `types.frozen` observable.
export function isNode(value: any) {
  return typeof value?.toJS === "function";
}
