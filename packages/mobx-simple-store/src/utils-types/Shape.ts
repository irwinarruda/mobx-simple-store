import type { MSSOptional } from "@models/MSSOptional";

// The properties of a model, with `?` in the ones that can be missing. `Pick` ties each
// one to the line that declares it, so the editor shows its comment and can rename it.
export type Shape<Observables> = Pick<Observables, RequiredKeys<Observables>> &
  Partial<
    Pick<Observables, Exclude<keyof Observables, RequiredKeys<Observables>>>
  >;

// `any` matches both sides of the condition, so it has to be asked in this direction
type RequiredKeys<T> = {
  [K in keyof T]: T[K] extends MSSOptional<any, any> ? never : K;
}[keyof T];
