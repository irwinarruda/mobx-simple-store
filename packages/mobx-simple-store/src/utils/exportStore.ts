import { action } from "mobx";
import { Hidden, isNode } from "./isNode";
import { Administration, FirstObservable, Store } from "./storeProperties";

type ExportArgs = { includeViews?: boolean };

type ModelExport = {
  properties: string[];
  views: string[];
  toJS(args?: ExportArgs): any;
};

// What `toJS` exports and the function itself, on the prototype of the store objects
export const Export = Symbol("export");

// Made once for each model. Its `toJS` keeps the names of that model, because a custom
// `toJS` can call the one of the model it extends, or give it another object as `this`.
export function createModelExport(properties: string[], views: string[]) {
  const modelExport: ModelExport = {
    properties,
    views,
    toJS: action("toJS", function (this: any, args?: ExportArgs) {
      return readModel(this, modelExport, args);
    }),
  };
  return modelExport;
}

// The `toJS` of every list of models. A reaction sees the list, but not its models.
export function modelsToJS(this: any[], args?: ExportArgs) {
  const models = this.slice();
  // A custom `toJS` can be a view, which a reaction does see, so no action goes around it.
  // The first one tells, because all of them are of the same model.
  const first = models.find(Boolean);
  if (first && first.toJS === first[Export].toJS) {
    return readModels(models, args);
  }
  return models.map((model) => (model ? model.toJS(args) : model));
}

// The `toJS` of every other list
export function valuesToJS(this: any[]) {
  return this.slice();
}

const readModels = action("toJS", (models: any[], args?: ExportArgs) =>
  models.map((model) => (model ? readNode(model, args) : model))
);

// The functions below only run inside one of the actions above. The models inside a store
// are read without calling their `toJS`, because starting an action for each one takes
// about as long as reading it.
function readNode(node: any, args?: ExportArgs) {
  const modelExport = node[Export];
  // A list, or a model with a custom `toJS`, is exported as anyone would do it
  return node.toJS === modelExport?.toJS
    ? readModel(node, modelExport, args)
    : node.toJS(args);
}

function readModel(store: any, modelExport: ModelExport, args?: ExportArgs) {
  const { properties, views } = modelExport;
  const boxes = getBoxes(store, modelExport);
  const data: any = {};
  for (let index = 0; index < properties.length; index++) {
    const name = properties[index];
    // A constant does not have a box, and neither does a property that a view replaced
    const box = boxes[FirstObservable + index];
    const value = box ? box.raw() : store[name];
    data[name] = isNode(value) ? readNode(value, args) : value;
  }
  if (args?.includeViews) {
    for (const name of views) {
      const value = store[name];
      if (typeof value !== "function") {
        data[name] = value;
      }
    }
  }
  return data;
}

// Where the values of a store object are. Reading them there is faster than through its
// accessors, but it misses what is different about a clone, a Proxy around the object, or
// one that was given to MobX, so those have no boxes here. An object of another model has
// none either, because its boxes are in the order of that model. A property that was
// deleted or defined again without MobX cannot be noticed.
function getBoxes(store: any, modelExport: ModelExport): any[] {
  const hidden = store[Hidden];
  return hidden?.[Store] === store &&
    !hidden[Administration] &&
    store[Export] === modelExport
    ? hidden
    : [];
}
