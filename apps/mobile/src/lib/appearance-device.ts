import type { ColorMode } from "../theme";

const key = "sangai-appearance";
export function readMode() {
  return typeof window === "undefined"
    ? null
    : window.localStorage.getItem(key);
}
export function writeMode(mode: ColorMode | "system") {
  window.localStorage.setItem(key, mode);
}
export function applyMode(
  mode: ColorMode,
  background: string,
  _system: boolean,
) {
  document.documentElement.dataset.appearance = mode;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", background);
}

export function readLanguage() {
  return window.localStorage.getItem("sangai-language");
}
export function writeLanguage(value: string) {
  window.localStorage.setItem("sangai-language", value);
}
