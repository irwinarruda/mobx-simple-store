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
}
