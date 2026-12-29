import {
  IArrayWillChange,
  IArrayWillSplice,
  intercept,
  observable,
} from "mobx";

import { SetObservableParams } from "@utils-types/SetObservableParams";
import { hiddenKey } from "@utils/hiddenKey";
import { isNullOrUndefined } from "@utils/isNullOrUndefined";
import { joinPaths } from "@utils/joinPaths";
import { mssError } from "@utils/mssError";
import { MSSOptional } from "./MSSOptional";
import { MSSModel } from "./MSSModel";

export class MSSArray<Child> {
  public child: Child;
  constructor(child: Child) {
    this.validateChild(child);
    this.child = child;
  }

  public validateChild(child: Child) {
    if (
      MSSOptional.isOptionalWithArray(child) ||
      MSSOptional.isOptionalWithOptional(child)
    ) {
      const type = !!child.includeNull ? "types.maybeNull" : "types.optional";
      mssError({
        message: `types.array cannot have a child ${type} that has a child ${type} or types.array`,
      });
    }
    if (MSSArray.isArray(child)) {
      mssError({ message: "types.array cannot have a child types.array" });
    }
  }

  create(initialData: Child[], currentPath = ""): any[] {
    const hasModelChild =
      MSSModel.isModel(this.child) ||
      MSSOptional.isOptionalWithModel(this.child);
    const observableArray = observable.array<any>(
      hasModelChild
        ? this.parseReadablesToModels(initialData, currentPath)
        : initialData,
      { deep: false }
    );
    if (hasModelChild) {
      intercept(observableArray, (change) =>
        this.parseChange(change, currentPath)
      );
    }
    return Object.defineProperty(observableArray, "toJS", {
      value(this: any[], args?: { includeViews?: boolean }) {
        return hasModelChild
          ? this.map((item) => item?.toJS(args))
          : this.slice();
      },
    });
  }

  // MobX sends every write through here before applying it: `update` is
  // `array[index] = value`, `splice` is everything else (push, replace, sort, length...).
  private parseChange(
    change: IArrayWillChange<any> | IArrayWillSplice<any>,
    currentPath: string
  ) {
    const { object, index } = change;
    if (change.type === "splice") {
      change.added = this.parseReadablesToModels(
        change.added,
        currentPath,
        index,
        new Set(object.slice(index, index + change.removedCount))
      );
      return change;
    }
    const currentModel = object[index];
    if (
      !isNullOrUndefined(currentModel) &&
      !isNullOrUndefined(change.newValue)
    ) {
      currentModel._hydrate(change.newValue);
      return null;
    }
    change.newValue = this.parseReadablesToModels(
      [change.newValue],
      currentPath,
      index
    )[0];
    return change;
  }

  // Models in `removedModels` are only being moved (sort, filter...), so they are kept.
  // Anything else is treated as data and becomes a new model.
  public parseReadablesToModels(
    readables: any[],
    currentPath: string,
    startIndex = 0,
    removedModels = new Set<any>()
  ) {
    let instance = ((this.child as any).child ?? this.child) as MSSModel<
      any,
      any,
      any
    >;
    let observableValues = [];
    for (let index in readables) {
      const readable = readables[index];
      if (isNullOrUndefined(readable)) {
        observableValues.push(undefined);
      } else if (removedModels.delete(readable)) {
        observableValues.push(readable);
      } else {
        observableValues.push(
          instance.create(
            readable,
            joinPaths(currentPath, startIndex + Number(index))
          )
        );
      }
    }
    return observableValues;
  }

  public static isArray(value: any) {
    return value instanceof MSSArray;
  }

  public static setObservable({
    observableData,
    name,
    instance,
    initialValue,
    isNullable = false,
    currentPath = "",
  }: SetObservableParams<MSSArray<any>>) {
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
          this[hiddenKey(name)].replace(updatedData);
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
              this[hiddenKey(name)].replace(updatedData);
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
