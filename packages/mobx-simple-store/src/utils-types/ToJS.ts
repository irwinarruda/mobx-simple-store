import type { ToJSON } from "./ParseJSON";

export type ToJS<Observables, Views> = <I extends boolean = false>(args?: {
  includeViews?: I;
}) => ToJSON<Observables, Views, I>;
