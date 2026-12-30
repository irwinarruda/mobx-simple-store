// `toJS` is optional because plain arrays do not have it, and assigning one to a list
// has to work: `store.list = []`.
export interface ObservableArray<T, JSON = T, JSONWithViews = JSON>
  extends Omit<Array<T>, "replace" | "push" | "unshift" | "splice"> {
  toJS?: <I extends boolean = false>(args?: {
    includeViews?: I;
  }) => (I extends true ? JSONWithViews : JSON)[];
  push(...value: JSON[]): number;
  unshift(...value: JSON[]): number;
  splice(
    start: number,
    deleteCount?: number | undefined,
    ...value: JSON[]
  ): T[];
  // MobX adds these to every list. They are optional for the same reason as `toJS`.
  clear?(): T[];
  remove?(item: T): boolean;
  replace?(items: JSON[]): T[];
}
