import { action, computed, flow, makeObservable, observable } from "mobx";

import { ParseJSON } from "@utils-types/ParseJSON";
import { Merge } from "@utils-types/Merge";
import { ParseModel, ToModel } from "@utils-types/ParseModel";
import { ApplyObservableParams } from "@utils-types/ApplyObservableParams";
import { SetObservableParams } from "@utils-types/SetObservableParams";
import { hiddenKey } from "@utils/hiddenKey";
import { isGenerator } from "@utils/isGenerator";
import { isNullOrUndefined } from "@utils/isNullOrUndefined";
import { joinPaths } from "@utils/joinPaths";
import { mssError } from "@utils/mssError";
import { safeAssign } from "@utils/safeAssign";
import { MSSArray } from "./MSSArray";
import { MSSConstant } from "./MSSConstant";
import { MSSOptional } from "./MSSOptional";

export class MSSModel<
  Observables extends object,
  Views extends object,
  Actions extends object
> {
  private currentObservables: Observables;
  private currentViews: Views;
  private currentActions: Actions;
  private userActions: Actions;

  constructor(
    initialObservables: Observables,
    initialViews?: Views,
    initialActions?: Actions
  ) {
    this.currentObservables = initialObservables;
    this.currentViews = initialViews || ({} as Views);
    const currentViewsClosure = this.currentViews;
    this.userActions = initialActions || ({} as Actions);
    this.currentActions = {
      toJS(args?: { includeViews?: boolean }) {
        const self = this as any;
        const data = {} as ParseJSON<MSSModel<Observables, any, any>>;
        for (const key of Object.keys(initialObservables as any)) {
          data[key as keyof typeof data] = !isNullOrUndefined(self[key]?.toJS)
            ? self[key].toJS(args)
            : self[key];
        }
        if (
          !isNullOrUndefined(currentViewsClosure) &&
          !isNullOrUndefined(args) &&
          args!.includeViews
        ) {
          for (const key of Object.keys(currentViewsClosure as any)) {
            data[key as keyof typeof data] = self[key];
          }
        }
        return data;
      },
      _hydrate(data: any) {
        const self = this as any;
        // Maybe change this to a more optimal way if there is problem with rendering
        for (const key of Object.keys(initialObservables as any)) {
          // since I'm setting every value, the low order _hydrate will allways be called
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
      if (MSSOptional.isOptional(instance)) {
        let child = instance.child;
        while (MSSOptional.isOptional(child)) {
          child = child.child;
        }
        MSSModel.applyObservable({
          observableData,
          observableOptions,
          name,
          instance: child,
          initialValue: initialData[name as keyof ParseJSON<this>],
          currentPath,
          isNullable: true,
        });
      } else {
        if (isNullOrUndefined(initialData[name as keyof ParseJSON<this>])) {
          mssError({
            message: `Missing data for property "${name}"`,
            currentPath,
          });
        }
        MSSModel.applyObservable({
          observableData,
          observableOptions,
          name,
          instance,
          initialValue: initialData[name as keyof ParseJSON<this>],
          currentPath,
        });
      }
    }

    for (const key of Object.keys(this.currentActions as Record<string, any>)) {
      observableData[key] = this.currentActions[key as keyof Actions];
      if (isGenerator(this.currentActions[key as keyof Actions])) {
        observableOptions[key] = flow;
      } else {
        observableOptions[key] = action;
      }
    }

    Object.defineProperties(
      observableData,
      Object.getOwnPropertyDescriptors(this.currentViews)
    );
    for (const key of Object.keys(this.currentViews as Record<string, any>)) {
      observableOptions[key] = computed;
    }

    return makeObservable(observableData, observableOptions);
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
    if (MSSModel.isModel(instance)) {
      MSSModel.setObservable({
        observableData,
        name,
        instance,
        initialValue,
        isNullable: isNullable,
        currentPath,
      });
      MSSModel.setObservableOptions(observableOptions, name);
    } else if (MSSArray.isArray(instance)) {
      MSSArray.setObservable({
        observableData,
        name,
        instance,
        initialValue,
        isNullable: isNullable,
        currentPath,
      });
      MSSArray.setObservableOptions(observableOptions, name);
    } else if (MSSConstant.isConstant(instance)) {
      MSSConstant.setObservable({
        observableData,
        name,
        initialValue,
      });
      MSSConstant.setObservableOptions(observableOptions, name);
    } else {
      observableData[name] = initialValue;
      observableOptions[name] = observable;
    }
  }

  public static setObservable({
    observableData,
    name,
    instance,
    initialValue,
    isNullable = false,
    currentPath = "",
  }: SetObservableParams<MSSModel<any, any, any>>) {
    const path = joinPaths(currentPath, name);
    if (!isNullable) {
      observableData[hiddenKey(name)] = instance!.create(initialValue, path);
      Object.defineProperty(observableData, name, {
        set(updatedData) {
          if (isNullOrUndefined(updatedData)) {
            mssError({
              message:
                "Cannot set undefined data. Try wrapping the model with types.optional or types.maybeNull",
            });
          }
          this[hiddenKey(name)]._hydrate(updatedData);
        },
        get() {
          return this[hiddenKey(name)];
        },
      });
    } else {
      if (isNullOrUndefined(initialValue)) {
        observableData[hiddenKey(name)] = undefined;
      } else {
        observableData[hiddenKey(name)] = instance!.create(initialValue, path);
      }
      Object.defineProperty(observableData, name, {
        set(updatedData) {
          if (isNullOrUndefined(updatedData)) {
            this[hiddenKey(name)] = undefined;
          } else {
            if (isNullOrUndefined(this[hiddenKey(name)])) {
              this[hiddenKey(name)] = instance!.create(updatedData, path);
            } else {
              this[hiddenKey(name)]._hydrate(updatedData);
            }
          }
        },
        get() {
          return this[hiddenKey(name)];
        },
      });
    }
  }

  public static setObservableOptions(observableOptions: any, name: string) {
    observableOptions[name] = false;
    observableOptions[hiddenKey(name)] = observable;
  }
}
