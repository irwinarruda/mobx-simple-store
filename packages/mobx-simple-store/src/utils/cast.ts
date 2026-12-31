import type { ObservableMap } from "@utils-types/ObservableMap";
import type { ToJSON } from "@utils-types/ParseJSON";
import type { ToJS } from "@utils-types/ToJS";

// `Store` is the type of the place that receives the value, and the JSON is checked
// against it. With no such place, as in `const loose = cast(json)`, the result is `any`.
export function cast<Store = any>(json: NotInferred<JSONOf<Store>, Store>) {
  return json as Store;
}

// A list takes what its `push` takes, and a model takes the JSON of its `toJS`. `splice`
// tells a list from a model with its own `length` and `push`. A custom `toJS` does not
// tell what the model takes, so nothing is checked.
type JSONOf<Store> =
  Store extends ObservableMap<any, infer JSON, any>
    ? Record<string, JSON>
    : Store extends {
          length: number;
          splice: any;
          push(...items: infer JSON): any;
        }
      ? JSON
      : Store extends { toJS?: ToJS<infer Observables, infer Views> }
        ? ToJSON<Observables, Views>
        : Store extends { toJS: any }
          ? any
          : Store;

// Keeps TypeScript from reading `Store` from the JSON itself, which would then always
// match. Same as `NoInfer`, which TypeScript only has since 5.4.
type NotInferred<T, Store> = [T][Store extends any ? 0 : never];
