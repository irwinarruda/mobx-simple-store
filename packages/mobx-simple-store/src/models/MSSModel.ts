import { asyncAction } from "@utils/asyncAction";
import { defineNode } from "@utils/defineNode";
import { hiddenKey } from "@utils/hiddenKey";
import { isGenerator } from "@utils/isGenerator";
import { isNode } from "@utils/isNode";
import { isNullOrUndefined } from "@utils/isNullOrUndefined";
import { mssError } from "@utils/mssError";
import { safeAssign } from "@utils/safeAssign";
import type { ApplyObservableParams } from "@utils-types/ApplyObservableParams";
import type { Merge } from "@utils-types/Merge";
import type { ParseJSON } from "@utils-types/ParseJSON";
import type { ParseModel, ToModel } from "@utils-types/ParseModel";
import { action, computed, makeObservable, observable } from "mobx";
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
      _hydrate(data: any, currentPath?: string) {
        const self = this as any;
        const observables = initialObservables as any;
        const keys = Object.keys(observables);
        // Before any write, so that a model with missing data keeps its old values
        for (const key of keys) {
          validateRequired(observables[key], key, data, currentPath);
        }
        // Plain data goes last: it changes models that the other keys may be moving
        if (keys.some((key) => getWriteOrder(data[key]) < 2)) {
          keys.sort((a, b) => getWriteOrder(data[a]) - getWriteOrder(data[b]));
        }
        // Maybe change this to a more optimal way if there is problem with rendering
        for (const key of keys) {
          self[key] = data[key];
        }
      },
      ...this.userActions,
    } as unknown as Actions;
  }

  // `actions` and `views` return a new model, so models that start from the same base
  // do not change each other. T is also part of `this`, so functions of the same block
  // can use each other.
  public actions<T extends object>(
    actionsList: T & ThisType<ToModel<Observables, Views, Merge<Actions, T>>>
  ) {
    // Generators are wrapped here, once, so that every store of the model shares them
    const actions: any = { ...this.userActions, ...actionsList };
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
      const value: any = this.currentActions[key as keyof Actions];
      if (value?.isMobXFlow) {
        // Already an action, so it only has to be hidden, as MobX does with the others.
        // Tests can still replace it with a mock.
        Object.defineProperty(observableData, key, {
          value,
          configurable: true,
          enumerable: false,
          writable: true,
        });
        observableOptions[key] = false;
      } else {
        observableData[key] = value;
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

function unwrapOptional(type: any) {
  while (MSSOptional.isOptional(type)) {
    type = type.child;
  }
  return type;
}

function validateRequired(
  type: any,
  name: string,
  data: any,
  currentPath?: string
) {
  if (!isNullOrUndefined(data[name]) || MSSOptional.isOptional(type)) {
    return;
  }
  // A direct write accepts `null`, so a model that comes from a store can hold it
  if (hasNode(type) || !isNode(data) || !(name in data)) {
    mssError({ message: `Missing data for property "${name}"`, currentPath });
  }
}
