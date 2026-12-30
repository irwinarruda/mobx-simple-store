import { action } from "mobx";
import { isNode } from "./isNode";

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
  const data: any = {};
  for (const name of properties) {
    const value = store[name];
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
