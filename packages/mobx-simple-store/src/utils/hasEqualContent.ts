// A larger value counts as different. It takes too long to compare, and too much of the
// call stack when each object is inside the one before.
const MaxObjects = 1000;
const JSONKinds = [Object, Array];

// Compares JSON and dates. Anything else is only equal to itself, and so is an object that
// is found twice, because it may be inside itself.
export function hasEqualContent(
  current: any,
  value: any,
  seen = new Set()
): boolean {
  if (Object.is(current, value)) {
    return true;
  }
  const kind = current?.constructor;
  if (kind !== value?.constructor) {
    return false;
  }
  if (kind === Date) {
    return Object.is(current.getTime(), value.getTime());
  }
  return JSONKinds.includes(kind) && hasEqualItems(current, value, seen);
}

function hasEqualItems(current: any, value: any, seen: Set<any>) {
  if (seen.has(current) || seen.size === MaxObjects) {
    return false;
  }
  seen.add(current);
  if (Array.isArray(current)) {
    // Twice as fast as reading a list by its keys
    return (
      current.length === value.length &&
      current.every((item, index) => hasEqualContent(item, value[index], seen))
    );
  }
  const keys = Object.keys(current);
  return (
    keys.length === Object.keys(value).length &&
    keys.every(
      (key) => key in value && hasEqualContent(current[key], value[key], seen)
    )
  );
}
