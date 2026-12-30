import { action } from "mobx";

// What a property, a model or a list has to write, and where
export type Write = {
  type: { write(node: any, value: any): void };
  node: any;
  value: any;
};

// A model or a list, which knows how to read data
export type NodeType = {
  create(data: any, path: string): any;
  update(node: any, data: any, path: string): void;
  plan(node: any, data: any, path: string, writes: Write[]): void;
  planEqual(node: any, data: any, writes: Write[]): boolean;
  hasSameConstants(node: any, data: any): boolean;
};

// Nothing is written before all the data was read. So data that is not valid changes
// nothing, and models that the data takes from a store are read as they were.
export const updateNode = action(
  (type: Pick<NodeType, "plan">, node: any, data: any, path: string) => {
    const writes: Write[] = [];
    type.plan(node, data, path, writes);
    for (const write of writes) {
      write.type.write(write.node, write.value);
    }
  }
);
