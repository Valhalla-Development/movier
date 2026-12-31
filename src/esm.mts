import * as api from "./index.js";

export * from "./index.js";

// Native Node ESM previously received the CommonJS namespace as its default.
// Keep those properties available while making the documented default callable.
const movier = Object.assign(api.getTitleDetailsByName.bind(undefined), api, {
    default: api.getTitleDetailsByName,
});

export default movier;
