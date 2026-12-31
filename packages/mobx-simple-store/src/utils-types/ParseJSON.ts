import type { MSSArray } from "@models/MSSArray";
import type { MSSMap } from "@models/MSSMap";
import type { MSSModel } from "@models/MSSModel";
import type { MSSOptional } from "@models/MSSOptional";
import type { Optional } from "./Optional";
import type { Shape } from "./Shape";

// The JSON of a model. The editor writes the result of a condition out in full, so
// people see plain JSON and not the types of the library. TypeScript compares stores
// without choosing `IncludeViews`, and the question comes first in this direction, and
// again next to the views, so that it does not need their types for that. Otherwise a
// getter could not give `this` to a function that takes a store.
export type ToJSON<
  Observables,
  Views,
  IncludeViews = false,
> = false extends IncludeViews
  ? {
      -readonly [K in keyof Shape<Observables>]: ToJSONValue<
        Observables[K & keyof Observables]
      >;
    }
  : {
      -readonly [K in keyof Shape<Observables>]: ToJSONValue<
        Observables[K & keyof Observables],
        true
      >;
    } & (IncludeViews extends true ? ViewValues<Views> : unknown);

// Views that take arguments have no value to export
type ViewValues<Views> = {
  [K in keyof Views as Views[K] extends (...args: any) => any
    ? never
    : K]: Views[K];
};

// The JSON of any type. The brackets in `[T] extends [...]` keep unions together,
// so that an array of `string | number` is not read as `string[] | number[]`.
// The first check is only a shortcut for most properties, and it also keeps `any`.
export type ToJSONValue<T, IncludeViews = false> = [T] extends [
  string | number | boolean,
]
  ? T
  : [T] extends [MSSModel<infer O, infer V, any>]
    ? ToJSON<O, V, IncludeViews>
    : [T] extends [MSSArray<infer C>]
      ? ToJSONValue<C, IncludeViews>[]
      : [T] extends [MSSMap<infer C>]
        ? Record<string, ToJSONValue<C, IncludeViews>>
        : [T] extends [MSSOptional<infer C, infer IncludeNull>]
          ? Optional<ToJSONValue<C, IncludeViews>, IncludeNull>
          : T;

export type ParseJSON<T, IncludeViews = false> =
  T extends MSSModel<infer O, infer V, any>
    ? ToJSON<O, V, IncludeViews>
    : never;
