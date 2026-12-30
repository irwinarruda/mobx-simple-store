import { createStoreClass } from "@utils/createStoreClass";
import { isNode } from "@utils/isNode";
import { safeAssign } from "@utils/safeAssign";
import {
  FirstObservable,
  NodeProperty,
  Property,
  ValueProperty,
} from "@utils/storeProperties";
import type { Merge } from "@utils-types/Merge";
import type { ParseJSON } from "@utils-types/ParseJSON";
import type { ParseModel, ToModel } from "@utils-types/ParseModel";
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
    return new MSSModel<Observables, Views, Merge<Actions, T>>(
      this.currentObservables,
      this.currentViews,
      { ...this.currentActions, ...actionsList } as any
    );
  }

  public views<T extends object>(
    viewsList: T & ThisType<ToModel<Observables, Merge<Views, T>, Actions>>
  ) {
    return new MSSModel<Observables, Merge<Views, T>, Actions>(
      this.currentObservables,
      safeAssign({}, this.currentViews, viewsList) as any,
      this.currentActions
    );
  }

  public create(
    initialData: ParseJSON<this>,
    currentPath = ""
  ): ParseModel<this> {
    this.StoreObject ||= this.createStoreClass();
    return new this.StoreObject(initialData, currentPath) as any;
  }

  // Called by the first store, because a model that refers to itself is not ready before
  private createStoreClass() {
    const properties = Object.entries(this.currentObservables).map(
      ([name, type], index) =>
        createProperty(name, type, FirstObservable + index)
    );
    return createStoreClass(properties, this.currentViews, {
      ...createDefaultActions(properties, Object.keys(this.currentViews)),
      ...this.currentActions,
    });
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

function createDefaultActions(properties: Property[], viewNames: string[]) {
  const names = properties.map(({ name }) => name);
  return {
    toJS(this: any, args?: { includeViews?: boolean }) {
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
    },
    _hydrate(this: any, data: any, currentPath?: string) {
      // Before any write, so that a model with missing data keeps its old values
      for (const property of properties) {
        property.validate(data, currentPath);
      }
      let writes = names;
      // Plain data goes last: it changes models that the other keys may be moving
      if (names.some((name) => getWriteOrder(data[name]) < 2)) {
        writes = names
          .slice()
          .sort((a, b) => getWriteOrder(data[a]) - getWriteOrder(data[b]));
      }
      // Maybe change this to a more optimal way if there is problem with rendering
      for (const name of writes) {
        this[name] = data[name];
      }
    },
  };
}

// Models and lists of a store, then arrays, which may hold some, then everything else
function getWriteOrder(value: any) {
  if (typeof value !== "object") {
    return 2;
  }
  if (isNode(value)) {
    return 0;
  }
  return Array.isArray(value) ? 1 : 2;
}
