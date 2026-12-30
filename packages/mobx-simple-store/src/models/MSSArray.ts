import { modelsToJS, valuesToJS } from "@utils/exportStore";
import { isNode } from "@utils/isNode";
import { isNullOrUndefined } from "@utils/isNullOrUndefined";
import { joinPaths } from "@utils/joinPaths";
import { mssError } from "@utils/mssError";
import { planEqual } from "@utils/planEqual";
import { updateNode, type Write } from "@utils/updateNode";
import {
  type IArrayWillChange,
  type IArrayWillSplice,
  type IObservableArray,
  intercept,
  isObservableArray,
  observable,
  untracked,
} from "mobx";
import { MSSModel } from "./MSSModel";
import { MSSOptional } from "./MSSOptional";

// Where a list of models is, for the errors of the models inside it
const Path = Symbol("path");

// Arrays of finished models, which a list stores as they are
const finishedRows = new WeakSet<any[]>();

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
    const { hasModelChild } = this;
    const observableArray = observable.array<any>(
      hasModelChild
        ? toItems(initialData).map((item, index) =>
            this.createRow(item, joinPaths(currentPath, index))
          )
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
      if (!finishedRows.delete(change.added)) {
        // Models that the same write removes are only being moved (sort, filter...),
        // so they are kept. Anything else is treated as data and becomes a new model.
        const takeModel = createTakeModel(
          object.slice(index, index + change.removedCount)
        );
        change.added = toItems(change.added).map((item, offset) =>
          isNode(item) && takeModel(item)
            ? item
            : this.createRow(item, joinPaths(currentPath, index + offset))
        );
      }
      return change;
    }
    const currentModel = object[index];
    if (change.newValue === currentModel) {
      return null;
    }
    const path = joinPaths(currentPath, index);
    // Plain data updates the model that is already there. A model is copied into a new
    // one, because writing over the old one would lose it when two items are swapped.
    if (isDataFor(currentModel, change.newValue)) {
      this.model.update(currentModel, change.newValue, path);
      return null;
    }
    change.newValue = this.createRow(change.newValue, path);
    return change;
  };

  public update(list: IObservableArray, data: any, path: string) {
    // MobX notifies about every `replace`, even when nothing changes. `data` is read here,
    // outside of any action, so a reaction that copies a list from elsewhere follows it.
    const current = untracked(() => list.slice());
    if (hasSameItems(current, data)) {
      return;
    }
    if (!this.hasModelChild) {
      list.replace(data);
      return;
    }
    // Changes nothing, but MobX warns about it outside an action. It does not warn about
    // what `updateNode` writes, because that is an action.
    list.splice(0, 0);
    updateNode(this, list, data, path);
  }

  // Adds to `writes` what has to change in `list` to hold `data`
  public plan(list: any[], data: any, path: string, writes: Write[]) {
    const old = list.slice();
    const rows = this.hasModelChild
      ? this.planRows(old, toItems(data), path, writes)
      : toValues(data, path);
    if (!hasSameItems(old, rows)) {
      writes.push({ type: this, node: list, value: rows });
    }
  }

  public write(list: any, rows: any[]) {
    finishedRows.add(rows);
    list.replace(rows);
  }

  // Rows of the list that come back as they are stay, new data updates the row that it is
  // about, and anything else becomes a new row
  private planRows(old: any[], items: any[], path: string, writes: Write[]) {
    // Most writes change a few rows of a large list, so the rows before and after those,
    // which are in their place already, do not get a closer look
    const start = countSameAtStart(old, items);
    const left = old.slice(start);
    const changed = items.slice(start);
    const end = countSameAtEnd(left, changed);
    left.length -= end;
    changed.length -= end;
    const takeModel = createTakeModel(left);
    // Before anything else, so that no data updates a row that comes back as it is
    const isMoved = changed.map((item) => isNode(item) && takeModel(item));
    const findRow = this.createRowFinder(old, left);
    const missing: number[] = [];
    changed.forEach((item, offset) => {
      if (isMoved[offset]) {
        return;
      }
      const index = start + offset;
      const itemPath = joinPaths(path, index);
      const row = findRow(item, index);
      if (this.planRow(row, item, itemPath, writes, takeModel)) {
        items[index] = row;
      } else if (isNullOrUndefined(this.model.getId(item))) {
        missing.push(index);
      } else {
        items[index] = this.createRow(item, itemPath);
      }
    });
    if (missing.length === 0) {
      return items;
    }
    // One row that is added or removed moves all the rows after it, so without an `id` a
    // row can still be equal to one that was in another place
    const findEqual = this.model.createValueFinder(
      left.filter((row, offset) => row && row !== items[start + offset])
    );
    for (const index of missing) {
      const item = items[index];
      const itemPath = joinPaths(path, index);
      const row = findEqual(item);
      // The one in the same place is known to be different
      const isEqual =
        row !== old[index] &&
        this.planRow(row, item, itemPath, writes, takeModel);
      items[index] = isEqual ? row : this.createRow(item, itemPath);
    }
    return items;
  }

  // Data is about the row with its `id`, or without one, about the row in its place. `left`
  // has the rows that did not come back, the only ones that data can be about.
  private createRowFinder(rows: any[], left: any[]) {
    let rowsById: Map<unknown, any> | undefined;
    return (item: any, index: number) => {
      const id = this.model.getId(item);
      // Rows rarely move, so most of the time there is no need for a map
      if (isNullOrUndefined(id) || this.model.getId(rows[index]) === id) {
        return rows[index];
      }
      rowsById ??= new Map(left.map((row) => [this.model.getId(row), row]));
      return rowsById.get(id);
    };
  }

  // Whether `row` can stay with the data of `item`. If so, `writes` has what changes in it.
  private planRow(
    row: any,
    item: any,
    path: string,
    writes: Write[],
    takeModel: (row: any) => boolean
  ) {
    if (!isDataFor(row, item)) {
      return false;
    }
    // Without an `id` nobody can say which row the data is about, so it has to be equal
    if (isNullOrUndefined(this.model.getId(item))) {
      const { length } = writes;
      if (this.model.planEqual(row, item, writes) && takeModel(row)) {
        return true;
      }
      // The row does not stay, so nothing is written to it
      writes.length = length;
      return false;
    }
    if (!this.model.hasSameConstants(row, item) || !takeModel(row)) {
      return false;
    }
    this.model.plan(row, item, path, writes);
    return true;
  }

  // Whether `list` holds `data` already. If so, `writes` gets the values of `types.frozen`
  // that are equal, but not the same objects.
  public planEqual(list: any[], data: any, writes: Write[]) {
    const isSame =
      list.length === data.length &&
      list.every((item, index) =>
        planEqual(this.model, item, data[index], writes)
      );
    if (isSame && !this.hasModelChild && !hasSameItems(list, data)) {
      writes.push({ type: this, node: list, value: Array.from(data) });
    }
    return isSame;
  }

  // Its rows are matched one by one, and each one asks this about itself
  public hasSameConstants() {
    return true;
  }

  private createRow(item: any, path: string) {
    return isNullOrUndefined(item) ? item : this.model.create(item, path);
  }

  private get model(): MSSModel<any, any, any> {
    return (this.child as any).child ?? this.child;
  }

  private get hasModelChild() {
    return MSSModel.isModel(this.model);
  }

  public static isArray(value: any) {
    return value instanceof MSSArray;
  }
}

// Whether there is a model, and `value` is plain data that can be written over it
function isDataFor(model: any, value: any) {
  return (
    !isNullOrUndefined(model) && !isNullOrUndefined(value) && !isNode(value)
  );
}

function hasSameItems(items: any[], data: any) {
  return (
    items.length === data.length &&
    items.every((item, index) => Object.is(item, data[index]))
  );
}

// Loops, because these go through a whole large list for one row that changes
function countSameAtStart(old: any[], items: any[]) {
  const max = Math.min(old.length, items.length);
  let count = 0;
  while (count < max && old[count] === items[count]) {
    count++;
  }
  return count;
}

function countSameAtEnd(old: any[], items: any[]) {
  const max = Math.min(old.length, items.length);
  let count = 0;
  while (
    count < max &&
    old[old.length - 1 - count] === items[items.length - 1 - count]
  ) {
    count++;
  }
  return count;
}

// Any object is read as a list of models, because some servers send `{}` for an empty
// list. `Array.from` would also read the body of an error as an empty list. No data at
// all, `null` or `undefined`, is an empty list too. A list of MobX 6 without proxies has no
// keys, so `Object.values` would lose its rows.
function toItems(data: any) {
  const list = data ?? [];
  return Object.values<any>(isObservableArray(list) ? list.slice() : list);
}

// `{}` is also an empty list of values. With keys in it, it is not a list, and
// `Array.from` would lose them.
function toValues(data: any, currentPath: string) {
  const values = Array.from<any>(data);
  if (values.length === 0 && Object.keys(data).length > 0) {
    mssError({ message: "An object is not a list", currentPath });
  }
  return values;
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
