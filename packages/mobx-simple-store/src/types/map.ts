import { MSSMap } from "@models/MSSMap";

export function map<T>(child: T) {
  return new MSSMap(child);
}
