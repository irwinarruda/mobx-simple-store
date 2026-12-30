import { MSSFrozen } from "@models/MSSFrozen";
import { hasEqualContent } from "./hasEqualContent";
import { isNullOrUndefined } from "./isNullOrUndefined";
import type { Write } from "./updateNode";

// Whether `current` holds `value`, the data for its `type`, already. If so, `writes` gets
// the objects of `types.frozen` that are equal, but not the same: JSON always brings new
// ones, so they are compared by content.
export function planEqual(
  type: any,
  current: any,
  value: any,
  writes: Write[]
): boolean {
  if (Object.is(current, value)) {
    return true;
  }
  if (isNullOrUndefined(current) || isNullOrUndefined(value)) {
    return false;
  }
  return MSSFrozen.isFrozen(type)
    ? hasEqualContent(current, value)
    : typeof type.planEqual === "function" &&
        type.planEqual(current, value, writes);
}
