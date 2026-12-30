import { action } from "mobx";

export type Write = () => void;

type NodeType = {
  plan(node: any, data: any, path: string, writes: Write[]): void;
};

// Nothing is written before all the data was read. So data that is not valid changes
// nothing, and models that the data takes from a store are read as they were.
export const updateNode = action(
  (type: NodeType, node: any, data: any, path: string) => {
    const writes: Write[] = [];
    type.plan(node, data, path, writes);
    for (const write of writes) {
      write();
    }
  }
);
