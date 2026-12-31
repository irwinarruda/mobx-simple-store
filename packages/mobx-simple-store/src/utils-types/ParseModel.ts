import type { MSSArray } from "@models/MSSArray";
import type { MSSMap } from "@models/MSSMap";
import type { MSSModel } from "@models/MSSModel";
import type { MSSOptional } from "@models/MSSOptional";
import type { ObservableArray } from "./ObservableArray";
import type { ObservableMap } from "./ObservableMap";
import type { Optional } from "./Optional";
import type { ParseActions } from "./ParseActions";
import type { ToJSONValue } from "./ParseJSON";

// The store created from a model
export type ToModel<Observables, Views, Actions> = ToValues<Observables> &
  Views &
  ParseActions<Actions, Observables, Views>;

type AnyOptional = MSSOptional<any, any>;

// The same keys as in `Shape`, but filtered with `as`, which TypeScript only works out
// when it reads a property. A model with a getter that returns itself needs that, or it
// becomes `any`. `-readonly` because such a property can be changed in the store.
type ToValues<T> = {
  -readonly [K in keyof T as T[K] extends AnyOptional
    ? never
    : K]: ToModelValue<T[K]>;
} & {
  -readonly [K in keyof T as T[K] extends AnyOptional
    ? K
    : never]?: ToModelValue<T[K]>;
};

// A model that is inside another one, or that a function receives. `toJS` is optional
// when it only has data, so that plain JSON can be used in its place.
type ToChildModel<Observables, Views, Actions> =
  | keyof Views
  | keyof Actions extends never
  ? ToValues<Observables> & Partial<ParseActions<Actions, Observables, Views>>
  : ToModel<Observables, Views, Actions>;

// The value created from any type. See `ToJSONValue` for the brackets.
export type ToModelValue<T> = [T] extends [string | number | boolean]
  ? T
  : [T] extends [MSSModel<infer O, infer V, infer A>]
    ? ToChildModel<O, V, A>
    : [T] extends [MSSArray<infer C>]
      ? ToModelArray<C>
      : [T] extends [MSSMap<infer C>]
        ? ObservableMap<ToModelValue<C>, ToJSONValue<C>, ToJSONValue<C, true>>
        : [T] extends [MSSOptional<infer C, infer IncludeNull>]
          ? Optional<ToModelValue<C>, IncludeNull>
          : T;

// `C extends` (without brackets) lets generic functions use the items of a
// `types.array(types.frozen<T>())`. `All` is C with its union still together.
type ToModelArray<C, All = C> = C extends
  | MSSModel<any, any, any>
  | MSSArray<any>
  | MSSMap<any>
  | MSSOptional<any, any>
  ? ObservableArray<ToModelValue<All>, ToJSONValue<All>, ToJSONValue<All, true>>
  : ObservableArray<All>;

export type ParseModel<T> =
  T extends MSSModel<infer O, infer V, infer A> ? ToChildModel<O, V, A> : never;

// What `create` returns: always a real store, so `toJS` is never optional
export type CreatedModel<T> =
  T extends MSSModel<infer O, infer V, infer A> ? ToModel<O, V, A> : never;
