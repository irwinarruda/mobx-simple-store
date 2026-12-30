import { MSSModel } from "@models/MSSModel";
import { safeAssign } from "@utils/safeAssign";
import type { Merge } from "@utils-types/Merge";

type AnyModel = MSSModel<any, any, any>;

// The composed model always uses the default toJS and _hydrate
type ComposeActions<A, B> = {
  [K in keyof Merge<A, B> as Exclude<K, "toJS" | "_hydrate">]: Merge<A, B>[K];
};

type Compose<Models> = Models extends [
  MSSModel<infer AO, infer AV, infer AA>,
  MSSModel<infer BO, infer BV, infer BA>,
  ...infer Rest,
]
  ? Compose<
      [MSSModel<Merge<AO, BO>, Merge<AV, BV>, ComposeActions<AA, BA>>, ...Rest]
    >
  : Models extends [infer Model]
    ? Model
    : never;

export function compose<Models extends [AnyModel, AnyModel, ...AnyModel[]]>(
  ...models: Models
): Compose<Models>;

export function compose(...models: AnyModel[]) {
  const modelData = { observables: {}, actions: {}, views: {} } as any;
  for (const model of models) {
    const { observables, actions, views } = model.getProperties();
    Object.assign(modelData.observables, observables);
    Object.assign(modelData.actions, actions);
    safeAssign(modelData.views, views);
  }
  // A custom toJS or _hydrate only knows about its own model
  delete modelData.actions.toJS;
  delete modelData.actions._hydrate;
  return new MSSModel(
    modelData.observables,
    modelData.views,
    modelData.actions
  );
}
