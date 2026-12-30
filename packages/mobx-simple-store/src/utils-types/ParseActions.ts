import type { ToJSON } from "./ParseJSON";

// `toJS` is in only one of the two objects. TypeScript reads a property that is in both
// before it is needed, and then a custom `toJS` could not use `this`.
export type ParseActions<A, O, V> = {
  toJS: A extends { toJS: infer CustomToJS }
    ? ParseAction<CustomToJS>
    : <I extends boolean = false>(args?: {
        includeViews?: I;
      }) => ToJSON<O, V, I>;
} & {
  [P in keyof A as P extends "toJS" ? never : P]: ParseAction<A[P]>;
};

// The first check keeps functions that return `any`, which also matches a Generator
type ParseAction<T> = T extends (...args: any) => string
  ? T
  : T extends (...args: infer Args) => Generator<any, infer R, any>
    ? (...args: Args) => Promise<Awaited<R>>
    : T;
