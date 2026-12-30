import type { MSSArray } from "@models/MSSArray";
import type { MSSModel } from "@models/MSSModel";
import type { MSSOptional } from "@models/MSSOptional";
import type { IsAny } from "./IsAny";
import type { NotNullableKeys } from "./NotNullableKeys";
import type { NullableKeys } from "./NullableKeys";
import type { ObservableArray } from "./ObservableArray";
import type { Optional } from "./Optional";
import type { ParseActions } from "./ParseActions";
import type { ToJSONValue } from "./ParseJSON";

// The store created from a model
export type ToModel<Observables, Views, Actions> = {
  [K in NotNullableKeys<Observables>]: ToModelValue<Observables[K]>;
} & {
  [K in NullableKeys<Observables>]?: ToModelValue<Observables[K]>;
} & Views &
  ParseActions<Actions, Observables, Views>;

// The value created from any type. See `ToJSONValue` for the brackets.
export type ToModelValue<T> =
  IsAny<T> extends true
    ? T
    : [T] extends [MSSModel<infer O, infer V, infer A>]
      ? ToModel<O, V, A>
      : [T] extends [MSSArray<infer C>]
        ? ToModelArray<C>
        : [T] extends [MSSOptional<infer C, infer IncludeNull>]
          ? Optional<ToModelValue<C>, IncludeNull>
          : T;

// `C extends` (without brackets) lets generic functions use the items of a
// `types.array(types.frozen<T>())`. `All` is C with its union still together.
type ToModelArray<C, All = C> = C extends
  | MSSModel<any, any, any>
  | MSSArray<any>
  | MSSOptional<any, any>
  ? ObservableArray<ToModelValue<All>, ToJSONValue<All>, ToJSONValue<All, true>>
  : ObservableArray<All>;

export type ParseModel<T> =
  T extends MSSModel<infer O, infer V, infer A> ? ToModel<O, V, A> : never;
