// Stands in for the "herdr" module, which exists only inside the app. Import
// this before the code under test, then set what the app would answer.
import { registerHooks } from "node:module";

export const app = { exec: async () => ({ code: 0, stdout: "", stderr: "" }), focused: null, spaces: [], panes: [] };
globalThis.herdrStub = app;

const source = `
  const app = globalThis.herdrStub;
  export const exec = (...args) => app.exec(...args);
  export const focused = () => app.focused;
  export const spaces = () => app.spaces;
  export const panes = () => app.panes;
`;
const url = `data:text/javascript,${encodeURIComponent(source)}`;

registerHooks({
  resolve: (specifier, context, next) => (specifier === "herdr" ? { url, shortCircuit: true } : next(specifier, context)),
});
