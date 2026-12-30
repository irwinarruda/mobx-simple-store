import { action, FlowCancellationError } from "mobx";

// Works like `flow` of MobX, which makes four new actions in every call and spends most
// of its time there. Here every call of every store shares the same three.
export function asyncAction(name: string, generator: any) {
  const start = action(name, generator);
  const step = action(`${name} - step`, runStep);
  const stop = action(`${name} - cancel`, stopSteps);

  function asyncFunction(this: any, ...args: any[]) {
    const steps = start.apply(this, args);
    let pending: any;
    let rejectPromise: any;
    const promise: any = new Promise((resolve, reject) => {
      rejectPromise = reject;

      function run(method: "next" | "throw", value?: any) {
        pending = undefined;
        let result: any;
        try {
          result = step(steps, method, value);
        } catch (error) {
          reject(error);
          return;
        }
        receive(result);
      }

      // Outside of the action, because a reaction to the step can still cancel or throw
      function receive(result: any) {
        if (result.then) {
          // An async generator
          result.then(receive, reject);
        } else if (result.done) {
          resolve(result.value);
        } else {
          pending = Promise.resolve(result.value);
          pending.then(
            (value: any) => run("next", value),
            (error: any) => run("throw", error)
          );
        }
      }

      run("next");
    });
    promise.cancel = () => stop(steps, pending, rejectPromise);
    return promise;
  }
  // What `isFlow` of MobX looks for
  asyncFunction.isMobXFlow = true;
  return asyncFunction;
}

function runStep(steps: any, method: "next" | "throw", value: any) {
  return steps[method](value);
}

function stopSteps(steps: any, pending: any, reject: (error: any) => void) {
  try {
    cancel(pending);
    // A `finally` can still yield a promise, and nobody waits for that one
    const last = Promise.resolve(steps.return().value);
    last.catch(() => {});
    cancel(last);
    reject(new FlowCancellationError());
  } catch (error) {
    reject(error);
  }
}

function cancel(promise: any) {
  if (typeof promise?.cancel === "function") {
    promise.cancel();
  }
}
