import type { Merge } from "./Merge";
import type { ToJSON } from "./ParseJSON";

export type ParseActions<A, O, V> = Merge<
  {
    toJS?: <I extends boolean = false>(args?: {
      includeViews?: I;
    }) => ToJSON<O, V, I>;
  },
  {
    // The first check keeps functions that return `any`, which also matches a Generator
    [P in keyof A]: A[P] extends (...args: any) => string
      ? A[P]
      : A[P] extends (...args: infer Args) => Generator<any, infer R, any>
        ? (...args: Args) => Promise<Awaited<R>>
        : A[P];
  }
>;
