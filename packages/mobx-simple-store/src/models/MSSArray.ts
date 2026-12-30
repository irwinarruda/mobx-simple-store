import { isNode } from "@utils/isNode";
import { isNullOrUndefined } from "@utils/isNullOrUndefined";
import { joinPaths } from "@utils/joinPaths";
import { mssError } from "@utils/mssError";
import {
  type IArrayWillChange,
  type IArrayWillSplice,
  intercept,
  isObservableArray,
  observable,
} from "mobx";
import { MSSModel } from "./MSSModel";
import { MSSOptional } from "./MSSOptional";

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
    if (hasModelChild) {
      intercept(observableArray, (change) =>
        this.parseChange(change, currentPath)
      );
    }
    return Object.defineProperty(observableArray, "toJS", {
      value(this: any[], args?: { includeViews?: boolean }) {
        return hasModelChild
          ? this.map((item) =>
              isNullOrUndefined(item) ? item : item.toJS(args)
            )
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
        object.slice(index, index + change.removedCount)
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
  }

  // Models in `removedModels` are only being moved (sort, filter...), so they are kept.
  // Anything else is treated as data and becomes a new model.
  public parseReadablesToModels(
    readables: any[],
    currentPath: string,
    startIndex = 0,
    removedModels: any[] = []
  ) {
    const instance = ((this.child as any).child ?? this.child) as MSSModel<
      any,
      any,
      any
    >;
    const takeModel = createTakeModel(removedModels);
    // `Object.values` also reads a list that comes as an object, like `{ "0": {...} }`,
    // or as nothing. It sees no items in a MobX 6 list made with `useProxies: "never"`.
    const items = isObservableArray(readables)
      ? readables.slice()
      : Object.values(readables ?? []);
    return items.map((readable, index) =>
      isNullOrUndefined(readable) || takeModel(readable)
        ? readable
        : instance.create(readable, joinPaths(currentPath, startIndex + index))
    );
  }

  public static isArray(value: any) {
    return value instanceof MSSArray;
  }
}

// The function it returns finds a model in `models`, once for each place it has there.
// Most writes keep the order (filter, remove), so it looks ahead of the last one it found.
// Filling a Set is slow in a large list, so only a model that moved back needs it (sort).
function createTakeModel(models: any[]) {
  let next = 0;
  let others: Set<any> | undefined;
  return (item: any) => {
    const index = others ? -1 : models.indexOf(item, next);
    if (index < 0) {
      others ??= new Set(models);
      return others.delete(item);
    }
    models[index] = undefined;
    next = index + 1;
    return true;
  };
}
