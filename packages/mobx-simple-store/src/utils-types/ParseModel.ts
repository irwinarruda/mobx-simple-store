import { MSSArray } from "@models/MSSArray";
import { MSSModel } from "@models/MSSModel";
import { MSSOptional } from "@models/MSSOptional";
import { IsAny } from "./IsAny";
import { NotNullableKeys } from "./NotNullableKeys";
import { NullableKeys } from "./NullableKeys";
import { ObservableArray } from "./ObservableArray";
import { Optional } from "./Optional";
import { ParseActions } from "./ParseActions";
import { ToJSONValue } from "./ParseJSON";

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
  ? ObservableArray<
      ToModelValue<All>,
      ToJSONValue<All>,
      ToJSONValue<All, true>
    >
  : ObservableArray<All>;

export type ParseModel<T> =
  T extends MSSModel<infer O, infer V, infer A> ? ToModel<O, V, A> : never;
