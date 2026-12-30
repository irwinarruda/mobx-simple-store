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
  private blueprint?: ReturnType<typeof this.createBlueprint>;

  // Each block has some of the views, and all of them together have every one
  constructor(
    private observables: Observables,
    private viewBlocks: Views[] = [],
    private userActions = {} as Actions
  ) {}

  // What all the stores of a model share. The first store makes it, because most models
  // are only a step on the way to the next one and never have a store.
  private createBlueprint() {
    const observables = this.observables as Record<string, any>;
    const blocks = this.viewBlocks as unknown as [object];
    const views: object = safeAssign({}, ...blocks);
    const viewDescriptors: PropertyDescriptorMap =
      Object.getOwnPropertyDescriptors(views);
    for (const view of Object.values(viewDescriptors)) {
      // MobX hides getters and actions in the same way
      view.enumerable = false;
    }
    const defaultActions = {
      toJS(args?: { includeViews?: boolean }) {
        const self = this as any;
        const data = {} as ParseJSON<MSSModel<Observables, any, any>>;
        for (const key of Object.keys(observables)) {
          const value = self[key];
          data[key as keyof typeof data] = isNode(value)
            ? value.toJS(args)
            : value;
        }
        if (args?.includeViews) {
          for (const key of Object.keys(views)) {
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
    };
    const actions: Record<string, any> = Object.assign(
      defaultActions,
      this.userActions
    );
    const hiddenKeys = Object.keys(observables).map(hiddenKey);
    return { actions, viewDescriptors, hiddenKeys };
  }

  private getBlueprint() {
    return (this.blueprint ??= this.createBlueprint());
  }

  // `actions` and `views` return a new model, so models that start from the same base
  // do not change each other. T is also part of `this`, so functions of the same block
  // can use each other.
  public actions<T extends object>(
    actionsList: T & ThisType<ToModel<Observables, Views, Merge<Actions, T>>>
  ) {
    return new MSSModel<Observables, Views, Merge<Actions, T>>(
      this.observables,
      this.viewBlocks,
      Object.assign({}, this.userActions, actionsList) as any
    );
  }

  public views<T extends object>(
    viewsList: T & ThisType<ToModel<Observables, Merge<Views, T>, Actions>>
  ) {
    return new MSSModel<Observables, Merge<Views, T>, Actions>(
      this.observables,
      [...this.viewBlocks, viewsList] as any,
      this.userActions
    );
  }

  public create(
    initialData: ParseJSON<this>,
    currentPath = ""
  ): ParseModel<this> {
    const { actions, viewDescriptors, hiddenKeys } = this.getBlueprint();
    const observableData = {} as any;
    const observableOptions = {} as any;
    for (const [name, instance] of Object.entries<any>(
      this.observables as Record<string, any>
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

    for (const key of Object.keys(actions)) {
      observableData[key] = actions[key];
      if (isGenerator(actions[key])) {
        observableOptions[key] = flow;
      } else {
        observableOptions[key] = action;
      }
    }

    Object.defineProperties(observableData, viewDescriptors);
    for (const key of Object.keys(viewDescriptors)) {
      if (typeof viewDescriptors[key].value === "function") {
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
    for (const key of hiddenKeys) {
      if (key in store) {
        Object.defineProperty(store, key, { enumerable: false });
      }
    }
    return store;
  }

  public getProperties() {
    return {
      observables: this.observables,
      actions: this.userActions,
      viewBlocks: this.viewBlocks,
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
