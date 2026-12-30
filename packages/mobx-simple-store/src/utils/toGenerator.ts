// `Promise<T>` is only here to save work: TypeScript compares a promise with it by name,
// and with `PromiseLike<T>` member by member
export function* toGenerator<T>(p: Promise<T> | PromiseLike<T>) {
  return (yield p as Promise<T>) as T;
}
