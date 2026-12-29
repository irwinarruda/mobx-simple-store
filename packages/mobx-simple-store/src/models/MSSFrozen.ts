import { observable } from "mobx";

export class MSSFrozen {
  // A frozen value is replaced as a whole, so MobX does not look inside it. That is
  // `observable.ref` in MobX 6. MobX 7 renamed it, and importing the new name would
  // break MobX 6, but there `true` means the same when `deep` is `false`.
  public static annotation = (observable as any).ref ?? true;
  public static options = { deep: false };

  public static isFrozen(value: any): value is MSSFrozen {
    return value instanceof MSSFrozen;
  }
}
