// What every object has, like `toString` and `constructor`. The prototype of the store
// objects has it too, because there is no `Object.prototype` above it. The old names, like
// `__proto__`, are left out.
export const ObjectFunctions = Object.fromEntries(
  Object.entries(Object.getOwnPropertyDescriptors(Object.prototype)).filter(
    ([name]) => !name.startsWith("__")
  )
);
