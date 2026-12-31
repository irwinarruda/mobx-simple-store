import { Hidden } from "./isNode";
import { ObjectFunctions } from "./objectFunctions";
import { Store } from "./storeProperties";

export function safeAssign<T, A>(ob: T, a: A): T & A;
export function safeAssign<T, A, B>(ob: T, a: A, b: B): T & A & B;
export function safeAssign<T, A, B, C>(ob: T, a: A, b: B, c: C): T & A & B & C;
export function safeAssign<T, A, B, C, D>(
  ob: T,
  a: A,
  b: B,
  c: C,
  d: D
): T & A & B & C & D;
export function safeAssign<T, A, B, C, D, E>(
  ob: T,
  a: A,
  b: B,
  c: C,
  d: D,
  e: E
): T & A & B & C & D & E;
export function safeAssign<T, A, B, C, D, E, F>(
  ob: T,
  a: A,
  b: B,
  c: C,
  d: D,
  e: E,
  f: F
): T & A & B & C & D & E & F;

export function safeAssign(ob: any, ...o: any[]) {
  for (const obj of o) {
    if (typeof obj !== "undefined")
      Object.defineProperties(ob, getDescriptors(obj));
  }
  return ob;
}

function getDescriptors(obj: any): PropertyDescriptorMap {
  const descriptors: any = Object.getOwnPropertyDescriptors(obj);
  // A copy of a store object has the same hidden key, so it can be copied again
  const store = descriptors[Hidden]?.value[Store];
  if (!store) {
    return descriptors;
  }
  // The views and actions of a store object are on its prototype
  const functions: any = Object.getOwnPropertyDescriptors(
    Object.getPrototypeOf(store)
  );
  for (const name of Object.keys(ObjectFunctions)) {
    // The target has its own, unless a function of the model has the same name
    if (functions[name].value === ObjectFunctions[name].value) {
      delete functions[name];
    }
  }
  return { ...functions, ...descriptors };
}
