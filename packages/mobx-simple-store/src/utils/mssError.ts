export type MssErrorParams = {
  message: string;
  currentPath?: string;
};

export function mssError({ message, currentPath }: MssErrorParams): never {
  const place = currentPath ? ` at ${currentPath}` : "";
  throw new Error(`[mobx-simple-store] Error${place}: ${message}`);
}
