import { isNullOrUndefined } from "./isNullOrUndefined";

// Whether `value`, which is data for `type`, is what the store holds already
export function isEqual(type: any, current: any, value: any): boolean {
  if (Object.is(current, value)) {
    return true;
  }
  return (
    typeof type.isEqual === "function" &&
    !isNullOrUndefined(current) &&
    !isNullOrUndefined(value) &&
    type.isEqual(current, value)
  );
}
