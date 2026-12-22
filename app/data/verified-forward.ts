import december from "./forward-verification-20261221.json";
import prior from "./forward-results.json";
import extension from "./verified-extension-20261212.json";

// Personal entries are merged by the user store. A later batch can never
// replace a pre-existing result or any of the locked fields in seed.json.
export const verifiedForward = {...december,...extension.forward,...prior};
