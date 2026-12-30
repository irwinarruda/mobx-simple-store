import type { MSSOptional } from "@models/MSSOptional";

export type NullableKeys<T> = {
  [K in keyof T]: T[K] extends MSSOptional<any, any> ? K : never;
}[keyof T];
