import { MSSArray } from "@models/MSSArray";
import { MSSModel } from "@models/MSSModel";
import { MSSOptional } from "@models/MSSOptional";
import { IsAny } from "./IsAny";
import { NotNullableKeys } from "./NotNullableKeys";
import { NullableKeys } from "./NullableKeys";
import { Optional } from "./Optional";

// The JSON of a model
export type ToJSON<Observables, Views, IncludeViews = false> = {
  [K in NotNullableKeys<Observables>]: ToJSONValue<
    Observables[K],
    IncludeViews
  >;
} & {
  [K in NullableKeys<Observables>]?: ToJSONValue<Observables[K], IncludeViews>;
} & (IncludeViews extends true ? ViewValues<Views> : unknown);

// Views that take arguments have no value to export
type ViewValues<Views> = {
  [K in keyof Views as Views[K] extends (...args: any) => any
    ? never
    : K]: Views[K];
};

// The JSON of any type. The brackets in `[T] extends [...]` keep unions together,
// so that an array of `string | number` is not read as `string[] | number[]`.
export type ToJSONValue<T, IncludeViews = false> =
  IsAny<T> extends true
    ? T
    : [T] extends [MSSModel<infer O, infer V, any>]
      ? ToJSON<O, V, IncludeViews>
      : [T] extends [MSSArray<infer C>]
        ? ToJSONValue<C, IncludeViews>[]
        : [T] extends [MSSOptional<infer C, infer IncludeNull>]
          ? Optional<ToJSONValue<C, IncludeViews>, IncludeNull>
          : T;

export type ParseJSON<T, IncludeViews = false> =
  T extends MSSModel<infer O, infer V, any>
    ? ToJSON<O, V, IncludeViews>
    : never;
