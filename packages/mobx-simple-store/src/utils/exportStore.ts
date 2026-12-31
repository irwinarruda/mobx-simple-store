import { _getGlobalState, action } from "mobx";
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
    toJS: exporter(function (args) {
      return readModel(this, modelExport, args);
    }),
  };
  return modelExport;
}

// The `toJS` of every list of models
export const modelsToJS = exporter(function (args) {
  return this.slice().map((model: any) => model && readNode(model, args));
});

export const mapToJS = exporter(function (args) {
  const entries: [string, any][] = [];
  this.forEach((value: any, key: string) => {
    entries.push([key, isNode(value) ? readNode(value, args) : value]);
  });
  return Object.fromEntries(entries);
});

// The `toJS` of every other list
export function valuesToJS(this: any[]) {
  return this.slice();
}

// A component or a reaction must see every value that it exports, because a refresh writes
// the values and leaves the models and the list as they were. An action would hide them.
// Anywhere else one action goes around the whole export, which is faster.
function exporter(read: (this: any, args?: ExportArgs) => any): typeof read {
  const readInAction = action("toJS", read);
  return function toJS(args) {
    return _getGlobalState().trackingDerivation
      ? read.call(this, args)
      : readInAction.call(this, args);
  };
}

// The functions below only run inside an `exporter`. The models inside a store are read
// without calling their `toJS`, because starting an action for each one takes about as
// long as reading it.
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
