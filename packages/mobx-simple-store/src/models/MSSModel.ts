import { defineNode } from "@utils/defineNode";
import { hiddenKey } from "@utils/hiddenKey";
import { isEqual } from "@utils/isEqual";
import { isGenerator } from "@utils/isGenerator";
import { isNode } from "@utils/isNode";
import { isNullOrUndefined } from "@utils/isNullOrUndefined";
import { joinPaths } from "@utils/joinPaths";
import { mssError } from "@utils/mssError";
import { safeAssign } from "@utils/safeAssign";
import { updateNode, type Write } from "@utils/updateNode";
import type { ApplyObservableParams } from "@utils-types/ApplyObservableParams";
import type { Merge } from "@utils-types/Merge";
import type { ParseJSON } from "@utils-types/ParseJSON";
import type { ParseModel, ToModel } from "@utils-types/ParseModel";
import { action, computed, flow, makeObservable, observable } from "mobx";
import { MSSArray } from "./MSSArray";
import { MSSConstant } from "./MSSConstant";
import { MSSFrozen } from "./MSSFrozen";
import { MSSOptional } from "./MSSOptional";

export class MSSModel<
  Observables extends object,
  Views extends object,
  Actions extends object,
> {
  private currentObservables: Observables;
  private currentViews: Views;
  private currentActions: Actions;
  private userActions: Actions;
  private viewDescriptors: Record<string, PropertyDescriptor>;
  private hiddenKeys: string[];
  // Properties with the name of a view or an action, which takes their place
  private replacedNames: Set<string>;

  constructor(
    initialObservables: Observables,
    initialViews?: Views,
    initialActions?: Actions
  ) {
    this.currentObservables = initialObservables;
    this.currentViews = initialViews || ({} as Views);
    const currentViewsClosure = this.currentViews;
    this.viewDescriptors = Object.getOwnPropertyDescriptors(this.currentViews);
    for (const view of Object.values(this.viewDescriptors)) {
      // MobX hides getters and actions in the same way
      view.enumerable = false;
    }
    this.hiddenKeys = Object.keys(initialObservables).map(hiddenKey);
    this.userActions = initialActions || ({} as Actions);
    this.currentActions = {
      toJS(args?: { includeViews?: boolean }) {
        const self = this as any;
        const data = {} as ParseJSON<MSSModel<Observables, any, any>>;
        for (const key of Object.keys(initialObservables as any)) {
          const value = self[key];
          data[key as keyof typeof data] = isNode(value)
            ? value.toJS(args)
            : value;
        }
        if (
          !isNullOrUndefined(currentViewsClosure) &&
          !isNullOrUndefined(args) &&
          args!.includeViews
        ) {
          for (const key of Object.keys(currentViewsClosure as any)) {
            const value = self[key];
            if (typeof value !== "function") {
              data[key as keyof typeof data] = value;
            }
          }
        }
        return data;
      },
      ...this.userActions,
    } as unknown as Actions;
    this.replacedNames = new Set([
      ...Object.keys(this.viewDescriptors),
      ...Object.keys(this.currentActions),
    ]);
  }

  // `actions` and `views` return a new model, so models that start from the same base
  // do not change each other. T is also part of `this`, so functions of the same block
  // can use each other.
  public actions<T extends object>(
    actionsList: T & ThisType<ToModel<Observables, Views, Merge<Actions, T>>>
  ) {
    return new MSSModel<Observables, Views, Merge<Actions, T>>(
      this.currentObservables,
      this.currentViews,
      { ...this.userActions, ...actionsList } as any
    );
  }

  public views<T extends object>(
    viewsList: T & ThisType<ToModel<Observables, Merge<Views, T>, Actions>>
  ) {
    return new MSSModel<Observables, Merge<Views, T>, Actions>(
      this.currentObservables,
      safeAssign({}, this.currentViews, viewsList) as any,
      this.userActions
    );
  }

  public create(
    initialData: ParseJSON<this>,
    currentPath = ""
  ): ParseModel<this> {
    const observableData = {} as any;
    const observableOptions = {} as any;
    for (const [name, instance] of Object.entries<any>(
      this.currentObservables as Record<string, any>
    )) {
      const initialValue = initialData[name as keyof ParseJSON<this>];
      validateRequired(instance, name, initialData, currentPath);
      const child = unwrapOptional(instance);
      MSSModel.applyObservable({
        observableData,
        observableOptions,
        name,
        instance: child,
        initialValue,
        currentPath,
        isNullable: child !== instance,
      });
    }

    for (const key of Object.keys(this.currentActions as Record<string, any>)) {
      observableData[key] = this.currentActions[key as keyof Actions];
      if (isGenerator(this.currentActions[key as keyof Actions])) {
        observableOptions[key] = flow;
      } else {
        observableOptions[key] = action;
      }
    }

    Object.defineProperties(observableData, this.viewDescriptors);
    for (const key of Object.keys(this.viewDescriptors)) {
      if (typeof this.viewDescriptors[key].value === "function") {
        // A view that takes arguments has no single value to cache. `false` also
        // clears the option of an action with the same name.
        observableOptions[key] = false;
      } else {
        observableOptions[key] = computed;
      }
    }

    const store = makeObservable(
      observableData,
      observableOptions,
      MSSFrozen.options
    );
    // MobX makes every observable enumerable, and only the public names should be
    // seen by JSON.stringify and by copies like `{ ...store }`
    for (const key of this.hiddenKeys) {
      if (key in store) {
        Object.defineProperty(store, key, { enumerable: false });
      }
    }
    return store;
  }

  public update(model: any, data: any, path: string) {
    updateNode(this, model, data, path);
  }

  // Adds to `writes` what has to change in `model` to hold `data`
  public plan(model: any, data: any, path: string, writes: Write[]) {
    for (const name of Object.keys(this.currentObservables)) {
      const type = this.currentObservables[name as keyof Observables];
      const value = data[name];
      validateRequired(type, name, data, path);
      if (!Object.is(value, model[name]) && !this.replacedNames.has(name)) {
        planProperty(model, name, type, value, path, writes);
      }
    }
  }

  // Data that `create` refuses is never equal, so that a list refuses it too
  public isEqual(model: any, data: any) {
    return Object.keys(this.currentObservables).every((name) => {
      const type = this.currentObservables[name as keyof Observables];
      return (
        !isMissing(type, name, data) &&
        isEqual(unwrapOptional(type), model[name], data[name])
      );
    });
  }

  // MobX tells nobody when a constant changes, so a row needs a new model for that
  public hasSameConstants(model: any, data: any): boolean {
    return Object.keys(this.currentObservables).every((name) => {
      const type = unwrapOptional(
        this.currentObservables[name as keyof Observables]
      );
      if (MSSConstant.isConstant(type)) {
        return Object.is(model[name], data[name]);
      }
      return (
        !MSSModel.isModel(type) ||
        isNullOrUndefined(model[name]) ||
        isNullOrUndefined(data[name]) ||
        type.hasSameConstants(model[name], data[name])
      );
    });
  }

  // A view called `id` does not count, because the data does not have it
  public getId(data: any) {
    return "id" in this.currentObservables ? data?.id : undefined;
  }

  public getProperties() {
    return {
      observables: this.currentObservables,
      actions: this.userActions,
      views: this.currentViews,
    };
  }

  public static isModel(value: any) {
    return value instanceof MSSModel;
  }

  public static applyObservable({
    observableData,
    observableOptions,
    name,
    instance,
    initialValue,
    currentPath,
    isNullable = false,
  }: ApplyObservableParams) {
    if (hasNode(instance)) {
      defineNode({
        observableData,
        name,
        instance,
        initialValue,
        isNullable,
        currentPath,
      });
      observableOptions[name] = false;
      observableOptions[hiddenKey(name)] = observable;
    } else if (MSSConstant.isConstant(instance)) {
      MSSConstant.setObservable({
        observableData,
        name,
        initialValue,
      });
      MSSConstant.setObservableOptions(observableOptions, name);
    } else {
      observableData[name] = initialValue;
      observableOptions[name] = MSSFrozen.isFrozen(instance)
        ? MSSFrozen.annotation
        : observable;
    }
  }
}

// Models and lists are kept in a hidden key. See `defineNode`.
function hasNode(type: any) {
  return MSSModel.isModel(type) || MSSArray.isArray(type);
}

function unwrapOptional(type: any) {
  while (MSSOptional.isOptional(type)) {
    type = type.child;
  }
  return type;
}

function planProperty(
  model: any,
  name: string,
  type: any,
  value: any,
  currentPath: string,
  writes: Write[]
) {
  const child = unwrapOptional(type);
  if (!hasNode(child) || isNullOrUndefined(value)) {
    writes.push(() => {
      model[name] = value;
    });
    return;
  }
  const path = joinPaths(currentPath, name);
  if (isNullOrUndefined(model[name]) || isNode(value)) {
    const node = child.create(value, path);
    writes.push(() => {
      // Writing it to the property itself would copy it once more
      model[hiddenKey(name)] = node;
    });
    return;
  }
  child.plan(model[name], value, path, writes);
}

function validateRequired(
  type: any,
  name: string,
  data: any,
  currentPath: string
) {
  if (isMissing(type, name, data)) {
    mssError({ message: `Missing data for property "${name}"`, currentPath });
  }
}

function isMissing(type: any, name: string, data: any) {
  if (!isNullOrUndefined(data[name]) || MSSOptional.isOptional(type)) {
    return false;
  }
  // A direct write accepts `null`, so a model that comes from a store can hold it
  return hasNode(type) || !isNode(data) || !(name in data);
}
