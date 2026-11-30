import { bootConfig } from "./config.js";
import { createBootAnimation } from "./animation.js";

const root = document.querySelector("#boot");
const app = document.querySelector("#app");
const replay = document.querySelector("#replay");
const note = document.querySelector("#media-note");

const boot = createBootAnimation({
  root,
  config: bootConfig,
});

boot.on("reveal", (detail) => {
  app.hidden = false;
  note.hidden = Boolean(detail.video);
});

boot.on("phase", (detail) => {
  document.documentElement.dataset.boot = detail.id;
});

replay.addEventListener("click", () => {
  app.hidden = true;
  note.hidden = true;
  boot.start();
});

boot.start();
