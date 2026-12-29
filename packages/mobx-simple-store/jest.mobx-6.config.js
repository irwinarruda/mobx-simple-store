import base from "./jest.config.js";

// The same tests on the oldest MobX that the library supports
export default {
  ...base,
  collectCoverage: false,
  moduleNameMapper: { ...base.moduleNameMapper, "^mobx$": "mobx-6" },
};
