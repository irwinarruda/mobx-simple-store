import { mapToJS } from "@utils/exportStore";
import { isNode } from "@utils/isNode";
import { isNullOrUndefined } from "@utils/isNullOrUndefined";
import { joinPaths } from "@utils/joinPaths";
import { mssError } from "@utils/mssError";
import { planEqual } from "@utils/planEqual";
import { type NodeType, updateNode, type Write } from "@utils/updateNode";
import type { ObservableMap } from "@utils-types/ObservableMap";
import type { ToJSONValue } from "@utils-types/ParseJSON";
import type { ToModelValue } from "@utils-types/ParseModel";
import { intercept, isObservableMap, observable } from "mobx";
import { MSSArray } from "./MSSArray";
import { MSSModel } from "./MSSModel";
import { MSSOptional } from "./MSSOptional";

// Entries from a planned refresh have already been converted and validated.
const writing = new WeakSet<Map<string, any>>();

export class MSSMap<Child> {
  public child: Child;
  private node?: NodeType;

  constructor(child: Child) {
    this.child = child;
    let type: any = child;
    while (MSSOptional.isOptional(type)) {
      type = type.child;
    }
    if (
      MSSModel.isModel(type) ||
      MSSMap.isMap(type) ||
      MSSArray.isArray(type)
    ) {
      this.node = type;
    }
  }

  create(
    data: Record<string, ToJSONValue<Child>>,
    path = ""
  ): ObservableMap<
    ToModelValue<Child>,
    ToJSONValue<Child>,
    ToJSONValue<Child, true>
  > {
    const map = observable.map<string, any>(undefined, { deep: false });
    for (const [key, value] of entries(data, path)) {
      map.set(key, this.createValue(value, joinPaths(path, key)));
    }
    intercept(map, (change) => {
      if (change.type === "delete" || writing.has(map)) {
        return change;
      }
      const key = change.name;
      checkKey(key, path);
      const itemPath = joinPaths(path, key);
      const current = map.get(key);
      const value = change.newValue;
      if (change.type === "update" && Object.is(current, value)) {
        return null;
      }
      if (this.canUpdate(current, value)) {
        this.node?.update(current, value, itemPath);
        return null;
      }
      change.newValue = this.createValue(value, itemPath);
      return change;
    });
    return Object.defineProperty(map, "toJS", { value: mapToJS }) as any;
  }

  private createValue(value: any, path: string) {
    return this.node && !isNullOrUndefined(value)
      ? this.node.create(value, path)
      : value;
  }

  private canUpdate(current: any, value: any) {
    return (
      this.node &&
      !isNullOrUndefined(current) &&
      !isNullOrUndefined(value) &&
      !isNode(value) &&
      this.node.hasSameConstants(current, value)
    );
  }

  public update(map: Map<string, any>, data: any, path: string) {
    updateNode(this, map, data, path);
  }

  public plan(map: Map<string, any>, data: any, path: string, writes: Write[]) {
    const next = new Map<string, any>();
    for (const [key, value] of entries(data, path)) {
      const current = map.get(key);
      const itemPath = joinPaths(path, key);
      if (Object.is(current, value)) {
        next.set(key, current);
      } else if (this.canUpdate(current, value)) {
        this.node?.plan(current, value, itemPath, writes);
        next.set(key, current);
      } else {
        next.set(key, this.createValue(value, itemPath));
      }
    }
    writes.push({ type: this, node: map, value: next });
  }

  public write(
    map: ReturnType<typeof observable.map<string, any>>,
    next: Map<string, any>
  ) {
    writing.add(map);
    try {
      map.replace(next);
    } finally {
      writing.delete(map);
    }
  }

  public planEqual(map: Map<string, any>, data: any, writes: Write[]): boolean {
    const items = entries(data, "");
    return (
      items.length === map.size &&
      items.every(
        ([key, value]) =>
          map.has(key) &&
          planEqual(this.node ?? this.child, map.get(key), value, writes)
      )
    );
  }

  // A map inside a list is a collection, not a row with its own id.
  public getId() {
    return undefined;
  }

  public hasSameConstants() {
    return true;
  }

  public static isMap(value: any) {
    return value instanceof MSSMap;
  }
}

function entries(data: any, currentPath: string): [string, any][] {
  if (isObservableMap(data) || data instanceof Map) {
    for (const key of data.keys()) {
      checkKey(key, currentPath);
    }
    return Array.from(data.entries());
  }
  if (typeof data !== "object" || !data || Array.isArray(data)) {
    mssError({ message: "A map needs a keyed object", currentPath });
  }
  return Object.entries(data);
}

// A number and its string would otherwise overwrite one another in the JSON.
function checkKey(key: unknown, currentPath: string) {
  if (typeof key !== "string") {
    mssError({ message: "Map keys must be strings", currentPath });
  }
}
