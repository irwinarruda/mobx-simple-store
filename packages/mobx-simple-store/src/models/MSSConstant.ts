export class MSSConstant {
  public static isConstant(value: any): value is MSSConstant {
    return value instanceof MSSConstant;
  }
}
