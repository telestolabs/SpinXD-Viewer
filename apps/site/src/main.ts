import "./style.css";

import { TIMELINE_SCHEMA_VERSION, VIEWER_PACKAGE_NAME } from "spinxd-viewer";

const status = document.querySelector<HTMLElement>("[data-testid='status']");

if (status) {
  status.textContent = `${VIEWER_PACKAGE_NAME} linked · shared Timeline v${TIMELINE_SCHEMA_VERSION}`;
}
