import { $mobx, action } from "mobx";
import { createAdministration } from "./createAdministration";
import { createModelExport, Export } from "./exportStore";
import { Hidden } from "./isNode";
import { mssError } from "./mssError";
import { ObjectFunctions } from "./objectFunctions";
import {
  Administration,
  FirstObservable,
  NodeProperty,
  Path,
  type Property,
  Store,
  ValueProperty,
  ViewProperty,
} from "./storeProperties";

// The class of the store objects of a model. They are normal objects: each property reads
// and writes its own observable, and every function is shared.
export function createStoreClass(
  properties: Property[],
  views: object,
  actions: object
) {
  // The functions, and the names that the object does not show. Both go on the prototype.
  // They are configurable, so that `safeAssign` can put something else over a copied one.
  const functions: PropertyDescriptorMap = Object.create(null);
  const hiddenAccessors: PropertyDescriptorMap = Object.create(null);
  const names = properties.map(({ name }) => name);
  // The default, which is an action already. A custom one takes its place.
  const modelExport = createModelExport(names, Object.keys(views));
  functions.toJS = {
    configurable: true,
    value: modelExport.toJS,
    writable: !names.includes("toJS"),
  };
  addActions(functions, actions, names);
  const firstView = FirstObservable + properties.length;
  const viewProperties = addViews(functions, views, firstView);
  for (const view of viewProperties) {
    hiddenAccessors[view.key] = view.accessor;
  }
  for (const property of properties) {
    const isGetter = property.name in hiddenAccessors;
    property.isReplaced = isGetter || property.name in functions;
    property.isAction =
      !isGetter && functions[property.name]?.writable === false;
  }
  const kept = properties.filter((property) => !property.isReplaced);
  const nodes = kept.filter((property) => property instanceof NodeProperty);
  for (const node of nodes) {
    hiddenAccessors[node.key] = node.hiddenAccessor;
  }
  const observed = [
    ...kept.filter((property) => property instanceof ValueProperty),
    ...viewProperties,
  ];
  const size = firstView + viewProperties.length;

  // MobX functions like `observe` start by reading `$mobx`, so the administration is made
  // only for the objects given to them. Each object has the key itself, because
  // `extendObservable` makes an empty administration for an object without it.
  const administrationAccessor = {
    get(this: any) {
      const hidden = this[Hidden];
      return (hidden[Administration] ||= createAdministration(
        hidden[Store],
        observed,
        hiddenAccessors
      ));
    },
  };

  class StoreObject {
    constructor(data: any, path: string) {
      const hidden = new Array(size);
      hidden[Store] = this;
      // Most objects are only values, and do not have to keep a path in memory
      if (nodes.length > 0) {
        hidden[Path] = path;
      }
      Object.defineProperty(this, Hidden, { value: hidden });
      Object.defineProperty(this, $mobx, administrationAccessor);
      for (const property of properties) {
        property.validate(data, path);
        if (!property.isReplaced) {
          property.create(this, data[property.name], path);
        }
      }
    }
  }
  // Libraries like axios call an object plain when nothing is above its prototype, and
  // write `[object Object]` for any other. But they read a plain object by its keys, so
  // they would send what a `toJSON` of the model leaves out.
  if (!functions.toJSON) {
    Object.setPrototypeOf(StoreObject.prototype, null);
  }
  Object.defineProperties(StoreObject.prototype, {
    ...ObjectFunctions,
    // Each store object has its own. A clone made by another library finds this one.
    [Hidden]: { value: null },
    [Export]: { value: modelExport },
    ...functions,
    ...hiddenAccessors,
  });
  return StoreObject;
}

function addActions(
  functions: PropertyDescriptorMap,
  actions: object,
  propertyNames: string[]
) {
  for (const [name, run] of Object.entries(actions)) {
    validateFunction(name, run);
    // An async action is an action already, and every model that has it shares it
    const value = run.isMobXFlow ? run : action(name, run);
    // A function can be replaced, as tests do. But when a property has the same name, the
    // write can be JSON for that property, and it must not take the place of the action.
    functions[name] = {
      configurable: true,
      value,
      writable: !propertyNames.includes(name),
    };
  }
}

function addViews(
  functions: PropertyDescriptorMap,
  views: object,
  firstIndex: number
) {
  const properties: ViewProperty[] = [];
  const descriptors: any = Object.getOwnPropertyDescriptors(views);
  for (const name of Reflect.ownKeys(descriptors)) {
    const view: PropertyDescriptor = descriptors[name];
    if (typeof name === "symbol") {
      // Not for MobX: these are for the language, like `Symbol.iterator`
      functions[name as any] = view;
    } else if (view.get) {
      const index = firstIndex + properties.length;
      properties.push(new ViewProperty(name, index, view));
    } else {
      validateFunction(name, view.value);
      // A view that takes arguments has no single value to cache
      functions[name] = {
        configurable: true,
        value: view.value,
        writable: true,
      };
    }
  }
  return properties;
}

function validateFunction(name: string, value: any) {
  if (typeof value !== "function") {
    mssError({ message: `"${name}" must be a function or a getter` });
  }
}
