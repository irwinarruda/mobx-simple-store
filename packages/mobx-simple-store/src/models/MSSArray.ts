import { isNode } from "@utils/isNode";
import { isNullOrUndefined } from "@utils/isNullOrUndefined";
import { joinPaths } from "@utils/joinPaths";
import { mssError } from "@utils/mssError";
import {
  type IArrayWillChange,
  type IArrayWillSplice,
  intercept,
  observable,
} from "mobx";
import { MSSModel } from "./MSSModel";
import { MSSOptional } from "./MSSOptional";

// Where a list of models is, for the errors of the models inside it
const Path = Symbol("path");

// The `toJS` of every list, so one more list costs only its data
function valuesToJS(this: any[]) {
  return this.slice();
}

function modelsToJS(this: any[], args?: { includeViews?: boolean }) {
  return this.map((item) => (isNullOrUndefined(item) ? item : item.toJS(args)));
}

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
      const type = child.includeNull ? "types.maybeNull" : "types.optional";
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
        : Array.from(initialData),
      { deep: false }
    );
    if (!hasModelChild) {
      return Object.defineProperty(observableArray, "toJS", {
        value: valuesToJS,
      });
    }
    intercept(observableArray, this.parseChange);
    return Object.defineProperties(observableArray, {
      [Path]: { value: currentPath },
      toJS: { value: modelsToJS },
    });
  }

  // MobX sends every write through here before applying it: `update` is
  // `array[index] = value`, `splice` is everything else (push, replace, sort, length...).
  // An arrow function, because MobX calls it without `this`. All lists of the type share it.
  private parseChange = (
    change: IArrayWillChange<any> | IArrayWillSplice<any>
  ) => {
    const { object, index } = change;
    const currentPath = (object as any)[Path];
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
    if (change.newValue === currentModel) {
      return null;
    }
    // Plain data updates the model that is already there. A model is copied into a new
    // one, because writing over the old one would lose it when two items are swapped.
    if (
      !isNullOrUndefined(currentModel) &&
      !isNullOrUndefined(change.newValue) &&
      !isNode(change.newValue)
    ) {
      currentModel._hydrate(change.newValue, joinPaths(currentPath, index));
      return null;
    }
    change.newValue = this.parseReadablesToModels(
      [change.newValue],
      currentPath,
      index
    )[0];
    return change;
  };

  // Models in `removedModels` are only being moved (sort, filter...), so they are kept.
  // Anything else is treated as data and becomes a new model.
  public parseReadablesToModels(
    readables: any[],
    currentPath: string,
    startIndex = 0,
    removedModels = new Set<any>()
  ) {
    const instance = ((this.child as any).child ?? this.child) as MSSModel<
      any,
      any,
      any
    >;
    const observableValues = [];
    for (const index in readables) {
      const readable = readables[index];
      if (isNullOrUndefined(readable)) {
        observableValues.push(readable);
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
}
