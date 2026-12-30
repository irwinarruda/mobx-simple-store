import type { MSSModel } from "@models/MSSModel";
import type { ParseJSON } from "@utils-types/ParseJSON";
import type { CreatedModel } from "@utils-types/ParseModel";

export type CreateStoreParams<T extends MSSModel<any, any, any>> = {
  model: T;
  initialData: ParseJSON<T>;
  windowPropertyName?: string;
};

export function createStore<T extends MSSModel<any, any, any>>({
  model,
  initialData,
  windowPropertyName,
}: CreateStoreParams<T>): () => CreatedModel<T> {
  let _store: CreatedModel<T>;
  return () => {
    if (!_store) {
      _store = model.create(initialData, windowPropertyName || ".");
      // The store has its own values. This function can live as long as the app, and would
      // keep the JSON in memory too.
      initialData = undefined as any;
      if (windowPropertyName && typeof window !== "undefined") {
        (window as any)[windowPropertyName] = _store;
      }
    }
    return _store;
  };
}
