// Same as `A & B`, but a key that exists in both comes only from B, as in `{ ...a, ...b }`
export type Merge<A, B> = [keyof A & keyof B] extends [never]
  ? A & B
  : { [K in keyof A as K extends keyof B ? never : K]: A[K] } & B;
