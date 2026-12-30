import type { SetObservableParams } from "@utils-types/SetObservableParams";
import { isObservableArray, untracked } from "mobx";
import { hiddenKey } from "./hiddenKey";
import { isNode } from "./isNode";
import { isNullOrUndefined } from "./isNullOrUndefined";
import { joinPaths } from "./joinPaths";
import { mssError } from "./mssError";

// A property that holds a model or a list. The node is kept in a hidden key, so that
// writing plain data to the property updates the node instead of replacing it.
export function defineNode({
  observableData,
  name,
  instance,
  initialValue,
  isNullable = false,
  currentPath = "",
}: SetObservableParams<{ create(data: any, currentPath: string): any }>) {
  const key = hiddenKey(name);
  const path = joinPaths(currentPath, name);
  observableData[key] = isNullOrUndefined(initialValue)
    ? initialValue
    : instance!.create(initialValue, path);
  Object.defineProperty(observableData, name, {
    enumerable: true,
    set(data) {
      const node = untracked(() => this[key]);
      if (isNullOrUndefined(data)) {
        if (!isNullable) {
          mssError({
            message:
              "Cannot set undefined data. Try wrapping the model with types.optional or types.maybeNull",
          });
        }
        this[key] = data;
      } else if (data === node) {
        return;
      } else if (isNullOrUndefined(node) || isNode(data)) {
        // A model or list that comes from a store is copied into a new one, because
        // writing over the old one would lose it when two properties are swapped
        this[key] = instance!.create(data, path);
      } else if (isObservableArray(node)) {
        // MobX notifies about every `replace`, even when nothing changes
        if (!hasSameItems(node, data)) {
          node.replace(data);
        }
      } else {
        node._hydrate(data, path);
      }
    },
    get() {
      return this[key];
    },
  });
}

function hasSameItems(list: any[], data: any) {
  // `data` is tracked, so a reaction that copies a list from elsewhere keeps following it
  const items = untracked(() => list.slice());
  return (
    items.length === data.length &&
    items.every((item, index) => Object.is(item, data[index]))
  );
}
