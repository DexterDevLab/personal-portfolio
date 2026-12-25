import { WebGLRenderer } from "three";
import { DPR } from "./config";

export function createRenderer(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
    stencil: false,
  });
  renderer.setClearColor(0x000000, 0);
  applyPixelRatio(renderer);
  return renderer;
}

/** `quality` < 1 lowers the resolution on devices that can't keep up. */
export function applyPixelRatio(renderer: WebGLRenderer, quality = 1) {
  const narrow = matchMedia("(max-width: 767px)").matches;
  const full = Math.min(window.devicePixelRatio || 1, narrow ? DPR.narrow : DPR.desktop);
  renderer.setPixelRatio(Math.max(Math.min(full, DPR.floor), full * quality));
}
