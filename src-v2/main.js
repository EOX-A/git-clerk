import "./assets/main.css";

import app, { luigiReady } from "./app.js";

// Wait for Luigi host initialization (or the 1-second iframe fallback) before mounting the Vue application.
luigiReady.then(() => app.mount("#app"));
