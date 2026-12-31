import { asyncAction } from "@utils/asyncAction";
import { createStoreClass } from "@utils/createStoreClass";
import { isGenerator } from "@utils/isGenerator";
import { Hidden } from "@utils/isNode";
import { isNullOrUndefined } from "@utils/isNullOrUndefined";
import { mssError } from "@utils/mssError";
import { safeAssign } from "@utils/safeAssign";
import {
  Administration,
  FirstObservable,
  NodeProperty,
  Property,
  ValueProperty,
} from "@utils/storeProperties";
import { updateNode, type Write } from "@utils/updateNode";
import type { Merge } from "@utils-types/Merge";
import type { ParseJSON } from "@utils-types/ParseJSON";
import type { CreatedModel, ToModel } from "@utils-types/ParseModel";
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
  private properties: Property[] = [];
  // The ones that are a constant or can have one inside, so not the plain values
  private constants: Property[] = [];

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
    // Generators are wrapped here, once, so that every store of the model shares them
    const actions: any = { ...this.currentActions, ...actionsList };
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

  // `[object]` only changes the order in which TypeScript works. It accepts the block
  // without reading its getters while `this` is still unknown, or all of them would be
  // `any` as soon as another function of the block uses `this`.
  public views<T extends object>(
    ...viewsList:
      | [T & ThisType<ToModel<Observables, Merge<Views, T>, Actions>>]
      | [object]
  ): MSSModel<Observables, Merge<Views, T>, Actions>;
  public views(viewsList: object): MSSModel<Observables, any, Actions> {
    return new MSSModel(
      this.currentObservables,
      safeAssign({}, this.currentViews, viewsList),
      this.currentActions
    );
  }

  public create(
    initialData: ParseJSON<this>,
    currentPath = ""
  ): CreatedModel<this> {
    this.StoreObject ||= this.createStoreClass();
    return new this.StoreObject(initialData, currentPath) as any;
  }

  // Called by the first store, because a model that refers to itself is not ready before
  private createStoreClass() {
    this.properties = Object.entries(this.currentObservables).map(
      ([name, type], index) =>
        createProperty(name, type, FirstObservable + index)
    );
    this.constants = this.properties.filter(
      (property) => property.constructor !== ValueProperty
    );
    return createStoreClass(
      this.properties,
      this.currentViews,
      this.currentActions
    );
  }

  // Writes data over one model. There has to be a store already, so the properties exist.
  public update(model: any, data: any, path: string) {
    for (const property of this.properties) {
      if (property.isAction) {
        mssError({
          message: `"${property.name}" is an action, so it is read only`,
          currentPath: path,
        });
      }
    }
    updateNode(this, model, data, path);
  }

  // Adds to `writes` what has to change in `model` to hold `data`. A refresh does this for
  // each value of each row, so it reads each one once, and not by its name: that gets
  // slower the more properties there are. But the name is right after `remove` of MobX,
  // which leaves the old observable where it was.
  public plan(model: any, data: any, path: string, writes: Write[]) {
    const isKnownByMobX = model[Hidden][Administration];
    for (const property of this.properties) {
      const { name, isReplaced } = property;
      const value = data[name];
      if (isNullOrUndefined(value)) {
        property.validate(data, path);
      }
      if (isReplaced) {
        continue;
      }
      const current = isKnownByMobX ? model[name] : property.read(model);
      if (!Object.is(current, value)) {
        property.plan(model, value, path, writes);
      }
    }
  }

  // Data that `create` refuses is never equal, so that a list refuses it too. A property
  // that a view or an action hides holds nothing, so its data does not count.
  public planEqual(model: any, data: any, writes: Write[]) {
    return this.properties.every(
      (property) =>
        !property.isMissing(data) &&
        (property.isReplaced ||
          property.planEqual(model, data[property.name], writes))
    );
  }

  // MobX tells nobody when a constant changes, so a row needs a new model for that
  public hasSameConstants(model: any, data: any) {
    return this.constants.every((property) =>
      property.hasSameConstants(model, data[property.name])
    );
  }

  // Looks a row up by the property that tells the most of `rows` apart, as an id would. It
  // only says where to look: the row it finds can still be different.
  public createValueFinder(rows: any[]) {
    let bestName = "";
    let bestRows = new Map<unknown, any>();
    for (const { name, isReplaced } of this.properties) {
      // A view or an action with the name of a property holds no data
      if (!isReplaced && bestRows.size < rows.length) {
        const rowsByValue = groupByValue(rows, name);
        if (rowsByValue.size > bestRows.size) {
          bestName = name;
          bestRows = rowsByValue;
        }
      }
    }
    return (data: any) => {
      const value = data?.[bestName];
      const row = bestRows.get(value);
      // Each row is found once. Comparing one large row with thousands of others that have
      // the same value would take seconds.
      bestRows.delete(value);
      return row;
    };
  }

  // A view called `id` does not count, because the data does not have it
  public getId(data: any) {
    return "id" in this.currentObservables ? data?.id : undefined;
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

// JSON always brings new objects, so they are never the ones of the store
function groupByValue(rows: any[], name: string) {
  const rowsByValue = new Map<unknown, any>();
  for (const row of rows) {
    const value = row[name];
    if (typeof value !== "object") {
      rowsByValue.set(value, row);
    }
  }
  return rowsByValue;
}
