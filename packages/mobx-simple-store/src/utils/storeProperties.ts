import { _getGlobalState, computed, observable, set } from "mobx";
import { hasEqualContent } from "./hasEqualContent";
import { hiddenKey } from "./hiddenKey";
import { Hidden, isNode } from "./isNode";
import { isNullOrUndefined } from "./isNullOrUndefined";
import { joinPaths } from "./joinPaths";
import { mssError } from "./mssError";
import { planEqual } from "./planEqual";
import type { NodeType, Write } from "./updateNode";

// `Hidden` is one key with a list, which costs less time and memory than a key for each
// thing the object has to remember. These are the positions:
// The object itself, because `this` can also be a Proxy or an `Object.create` around it
export const Store = 0;
// Where it is, for the errors of the models and lists inside it
export const Path = 1;
// What MobX knows about it. It is only there after MobX asks for it.
export const Administration = 2;
// From here on, a box for each property of the model, then a computed for each view
export const FirstObservable = 3;

// A property of a model, shared by all of its store objects. This one is a constant, so
// it is a normal property of the object.
export class Property {
  // A view or an action with the same name takes its place
  public isReplaced = false;
  public isAction = false;

  constructor(
    public name: string,
    protected isOptional: boolean
  ) {}

  public create(store: any, value: any, _path: string) {
    store[this.name] = value;
  }

  public validate(data: any, path?: string) {
    if (this.isMissing(data)) {
      mssError({
        message: `Missing data for property "${this.name}"`,
        currentPath: path,
      });
    }
  }

  public isMissing(data: any) {
    return (
      isNullOrUndefined(data[this.name]) &&
      !this.isOptional &&
      !this.isNullAccepted(data)
    );
  }

  // A direct write accepts `null`, so a model that comes from a store can hold it
  protected isNullAccepted(data: any) {
    return isNode(data) && this.name in data;
  }

  // The value, without looking for the property by its name when it has an observable
  public read(store: any) {
    return store[this.name];
  }

  // Whether the store holds `value` already. If so, `writes` gets the objects of
  // `types.frozen` that are equal, but not the same.
  public planEqual(store: any, value: any, _writes: Write[]) {
    return Object.is(store[this.name], value);
  }

  // Only asked to constants, and to models and lists, which can have one inside
  public hasSameConstants(store: any, value: any) {
    return Object.is(store[this.name], value);
  }

  // Adds to `writes` what has to change to hold `value`
  public plan(store: any, value: any, _path: string, writes: Write[]) {
    writes.push({ type: this, node: store, value });
  }

  public write(store: any, value: any) {
    store[this.name] = value;
  }
}

// A property with its own observable, which the accessor of the object reads and writes
export class ValueProperty extends Property {
  protected accessor = createAccessor(this, true);

  constructor(
    name: string,
    isOptional: boolean,
    protected index: number,
    // With `deep`, MobX also observes the objects and lists inside the value
    private options: { name: string; deep: boolean },
    // The name MobX knows it by
    public key = name
  ) {
    super(name, isOptional);
  }

  public create(store: any, value: any, _path: string) {
    store[Hidden][this.index] = observable.box(value, this.options);
    Object.defineProperty(store, this.name, this.accessor);
  }

  public read(store: any) {
    const box = this.getObservable(store);
    const { trackingDerivation, observableRequiresReaction } =
      _getGlobalState();
    // `get` also tells MobX about the read, which takes longer than the read itself. When
    // nothing tracks it, `raw` gives the same value.
    return trackingDerivation || observableRequiresReaction
      ? box.get()
      : box.raw();
  }

  // What `store.name = value` does
  public assign(store: any, value: any) {
    this.write(store, value);
  }

  public write(store: any, value: any) {
    // Who listens to the whole object, or to MobX with `spy`, only hears about writes that
    // go through the administration
    if (
      store[Hidden][Administration] ||
      _getGlobalState().spyListeners.length > 0
    ) {
      set(store, this.key, value);
    } else {
      this.getObservable(store).set(value);
    }
  }

  public planEqual(store: any, value: any, writes: Write[]) {
    const current = store[this.name];
    if (Object.is(current, value)) {
      return true;
    }
    if (this.options.deep || !hasEqualContent(current, value)) {
      return false;
    }
    writes.push({ type: this, node: store, value });
    return true;
  }

  public getObservable(store: any) {
    return store[Hidden][this.index];
  }
}

// A property that holds a model or a list. MobX writes straight to the names it knows, and
// only `assign` can read JSON, so MobX knows it by a hidden name.
export class NodeProperty extends ValueProperty {
  public hiddenAccessor = createAccessor(this, false);

  constructor(
    name: string,
    isOptional: boolean,
    index: number,
    private type: NodeType
  ) {
    super(name, isOptional, index, { name, deep: false }, hiddenKey(name));
    // `set` of MobX 6.0 replaces a property it does not know, if it can
    this.accessor.configurable = false;
  }

  public create(store: any, value: any, path: string) {
    const node = isNullOrUndefined(value)
      ? value
      : this.type.create(value, joinPaths(path, this.name));
    super.create(store, node, path);
  }

  public assign(store: any, value: any) {
    const node = this.getObservable(store).raw();
    const path = joinPaths(store[Hidden][Path], this.name);
    if (isNullOrUndefined(value)) {
      if (!this.isOptional) {
        mssError({
          message:
            "Cannot set undefined data. Try wrapping the model with types.optional or types.maybeNull",
        });
      }
      this.write(store, value);
    } else if (value === node) {
      return;
    } else if (isNullOrUndefined(node) || isNode(value)) {
      // A model or list that comes from a store is copied into a new one, because
      // writing over the old one would lose it when two properties are swapped
      this.write(store, this.type.create(value, path));
    } else {
      this.type.update(node, value, path);
    }
  }

  public planEqual(store: any, value: any, writes: Write[]) {
    return planEqual(this.type, store[this.name], value, writes);
  }

  public hasSameConstants(store: any, value: any) {
    const node = store[this.name];
    return (
      isNullOrUndefined(node) ||
      isNullOrUndefined(value) ||
      this.type.hasSameConstants(node, value)
    );
  }

  public plan(store: any, value: any, currentPath: string, writes: Write[]) {
    const node = store[this.name];
    const path = joinPaths(currentPath, this.name);
    if (isNullOrUndefined(value)) {
      super.plan(store, value, path, writes);
    } else if (isNullOrUndefined(node) || isNode(value)) {
      super.plan(store, this.type.create(value, path), path, writes);
    } else {
      this.type.plan(node, value, path, writes);
    }
  }

  protected isNullAccepted() {
    return false;
  }
}

export class ViewProperty {
  public accessor = createAccessor(this, false);

  constructor(
    public key: string,
    private index: number,
    private view: PropertyDescriptor
  ) {}

  public read(store: any) {
    return this.getObservable(store).get();
  }

  public assign(store: any, value: any) {
    this.getObservable(store).set(value);
  }

  // Made when the view is read for the first time, as MobX does. It is used even when
  // nothing observes the view, because MobX keeps its value during an action.
  public getObservable(store: any) {
    const hidden = store[Hidden];
    return (hidden[this.index] ||= computed(this.view.get!, {
      name: this.key,
      set: this.view.set,
      context: hidden[Store],
    }));
  }
}

function createAccessor(
  property: ValueProperty | ViewProperty,
  enumerable: boolean
): PropertyDescriptor {
  return {
    configurable: true,
    enumerable,
    get() {
      return property.read(this);
    },
    set(value) {
      property.assign(this, value);
    },
  };
}
