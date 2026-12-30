import { asyncAction } from "@utils/asyncAction";
import { createStoreClass } from "@utils/createStoreClass";
import { isGenerator } from "@utils/isGenerator";
import { isNode } from "@utils/isNode";
import { mssError } from "@utils/mssError";
import { safeAssign } from "@utils/safeAssign";
import {
  FirstObservable,
  NodeProperty,
  Property,
  ValueProperty,
} from "@utils/storeProperties";
import { updateNode, type Write } from "@utils/updateNode";
import type { Merge } from "@utils-types/Merge";
import type { ParseJSON } from "@utils-types/ParseJSON";
import type { CreatedModel, ToModel } from "@utils-types/ParseModel";
import { MSSArray } from "./MSSArray";
import { MSSConstant } from "./MSSConstant";
import { MSSFrozen } from "./MSSFrozen";
import { MSSOptional } from "./MSSOptional";

export class MSSModel<
  Observables extends object,
  Views extends object,
  Actions extends object,
> {
  private StoreObject?: ReturnType<typeof createStoreClass>;
  private properties: Property[] = [];

  constructor(
    private currentObservables: Observables,
    private currentViews = {} as Views,
    private currentActions = {} as Actions
  ) {}

  // `actions` and `views` return a new model, so models that start from the same base
  // do not change each other. T is also part of `this`, so functions of the same block
  // can use each other.
  public actions<T extends object>(
    actionsList: T & ThisType<ToModel<Observables, Views, Merge<Actions, T>>>
  ) {
    // Generators are wrapped here, once, so that every store of the model shares them
    const actions: any = { ...this.currentActions, ...actionsList };
    for (const name of Object.keys(actions)) {
      if (isGenerator(actions[name])) {
        actions[name] = asyncAction(name, actions[name]);
      }
    }
    return new MSSModel<Observables, Views, Merge<Actions, T>>(
      this.currentObservables,
      this.currentViews,
      actions
    );
  }

  // `[object]` only changes the order in which TypeScript works. It accepts the block
  // without reading its getters while `this` is still unknown, or all of them would be
  // `any` as soon as another function of the block uses `this`.
  public views<T extends object>(
    ...viewsList:
      | [T & ThisType<ToModel<Observables, Merge<Views, T>, Actions>>]
      | [object]
  ): MSSModel<Observables, Merge<Views, T>, Actions>;
  public views(viewsList: object): MSSModel<Observables, any, Actions> {
    return new MSSModel(
      this.currentObservables,
      safeAssign({}, this.currentViews, viewsList),
      this.currentActions
    );
  }

  public create(
    initialData: ParseJSON<this>,
    currentPath = ""
  ): CreatedModel<this> {
    this.StoreObject ||= this.createStoreClass();
    return new this.StoreObject(initialData, currentPath) as any;
  }

  // Called by the first store, because a model that refers to itself is not ready before
  private createStoreClass() {
    this.properties = Object.entries(this.currentObservables).map(
      ([name, type], index) =>
        createProperty(name, type, FirstObservable + index)
    );
    const names = this.properties.map(({ name }) => name);
    return createStoreClass(this.properties, this.currentViews, {
      toJS: createToJS(names, Object.keys(this.currentViews)),
      ...this.currentActions,
    });
  }

  // Writes data over one model. There has to be a store already, so the properties exist.
  public update(model: any, data: any, path: string) {
    for (const property of this.properties) {
      if (property.isAction) {
        mssError({
          message: `"${property.name}" is an action, so it is read only`,
          currentPath: path,
        });
      }
    }
    updateNode(this, model, data, path);
  }

  // Adds to `writes` what has to change in `model` to hold `data`
  public plan(model: any, data: any, path: string, writes: Write[]) {
    for (const property of this.properties) {
      property.validate(data, path);
      const { name, isReplaced } = property;
      const value = data[name];
      if (!isReplaced && !Object.is(model[name], value)) {
        property.plan(model, value, path, writes);
      }
    }
  }

  // Data that `create` refuses is never equal, so that a list refuses it too
  public isEqual(model: any, data: any) {
    return this.properties.every(
      (property) =>
        !property.isMissing(data) &&
        property.isEqual(model, data[property.name])
    );
  }

  // MobX tells nobody when a constant changes, so a row needs a new model for that
  public hasSameConstants(model: any, data: any) {
    return this.properties.every((property) =>
      property.hasSameConstants(model, data[property.name])
    );
  }

  // A view called `id` does not count, because the data does not have it
  public getId(data: any) {
    return "id" in this.currentObservables ? data?.id : undefined;
  }

  public getProperties() {
    return {
      observables: this.currentObservables,
      actions: this.currentActions,
      views: this.currentViews,
    };
  }

  public static isModel(value: any) {
    return value instanceof MSSModel;
  }
}

function createProperty(name: string, type: any, index: number) {
  const isOptional = MSSOptional.isOptional(type);
  while (MSSOptional.isOptional(type)) {
    type = type.child;
  }
  if (MSSModel.isModel(type) || MSSArray.isArray(type)) {
    return new NodeProperty(name, isOptional, index, type);
  }
  if (MSSConstant.isConstant(type)) {
    return new Property(name, isOptional);
  }
  // A frozen value is replaced as a whole, so MobX does not look inside it
  const deep = !MSSFrozen.isFrozen(type);
  return new ValueProperty(name, isOptional, index, { name, deep });
}

function createToJS(names: string[], viewNames: string[]) {
  return function toJS(this: any, args?: { includeViews?: boolean }) {
    const data: any = {};
    for (const name of names) {
      const value = this[name];
      data[name] = isNode(value) ? value.toJS(args) : value;
    }
    if (args?.includeViews) {
      for (const name of viewNames) {
        const value = this[name];
        if (typeof value !== "function") {
          data[name] = value;
        }
      }
    }
    return data;
  };
}
