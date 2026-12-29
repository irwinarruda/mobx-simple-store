import type { MSSOptional } from "@models/MSSOptional";

export type NotNullableKeys<T> = {
  [K in keyof T]: T[K] extends MSSOptional<any, any> ? never : K;
}[keyof T];
