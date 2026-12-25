import type { Camera, Scene, Texture } from "three";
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

/** Let the page handle input and paint before the next piece of work. */
export const breathe = () => new Promise<void>((resolve) => setTimeout(resolve));

/**
 * Get a scene ready for its first frame without freezing the page: shaders
 * compile in the background (KHR_parallel_shader_compile) and textures upload
 * one at a time. Nothing may render the scene until this resolves, or the
 * browser has to wait for every shader at once.
 */
export async function warmUp(renderer: WebGLRenderer, scene: Scene, camera: Camera, textures: Texture[] = []) {
  await renderer.compileAsync(scene, camera);
  for (const texture of textures) {
    await breathe();
    renderer.initTexture(texture);
  }
  await breathe();
}
