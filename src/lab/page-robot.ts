/**
 * The 3D assistant beside the page: the same RobotRig as in the room, alone
 * on a small transparent canvas. It has no loop of its own; the scroll driver
 * (src/scroll/sections/robot.ts) hands it a pose whenever something moves.
 */
import { DirectionalLight, Group, HemisphereLight, PerspectiveCamera, Scene } from "three";
import { disposeRenderer, disposeTree } from "./dispose";
import { contactShadow } from "./geometry";
import { MaterialSet, makeGradientMap, makeSharedMaterials } from "./materials";
import { createRenderer, warmUp } from "./renderer";
import { RobotRig, type Gesture } from "./scene/robot-rig";

export interface PageRobotPose {
  /** Seconds, for breathing, waving and the emblem. */
  t: number;
  /** Gait phase and stride (0 standing – 1 walking). */
  phase: number;
  stride: number;
  /** 0 = facing the reader (walking down), π = back turned (walking up). */
  heading: number;
  /** 0 = straight ahead, 1 = turned toward the section title. */
  look: number;
  /** Eyelids, 0 closed – 1 open. */
  blink: number;
  talking: boolean;
  gesture: Gesture;
  gestureWeight: number;
}

export interface PageRobotView {
  render(pose: PageRobotPose): void;
  resize(): void;
  dispose(): void;
}

export async function createPageRobot(canvas: HTMLCanvasElement, logoSrc: string | undefined, requestRender: () => void): Promise<PageRobotView> {
  const renderer = createRenderer(canvas);
  const scene = new Scene();
  // Looking slightly down, so walking toward the reader reads as walking down
  // the page. The view is 2.27 units tall; the robot fills about 3/4 of it.
  const camera = new PerspectiveCamera(20, 1, 1, 12);
  camera.position.set(0, 3.2, 6);
  camera.lookAt(0, 0.87, 0);

  scene.add(new HemisphereLight(0xfff6ea, 0x8a7f74, 1.5));
  const sun = new DirectionalLight(0xffffff, 2.1);
  sun.position.set(4, 7, 6);
  scene.add(sun);

  const gradientMap = makeGradientMap();
  const shared = makeSharedMaterials();
  const materials = new MaterialSet(gradientMap);
  const rig = new RobotRig({ shared, logoSrc, makeMaterials: () => materials, requestRender });
  const turn = new Group();
  turn.add(rig.body);
  scene.add(turn, contactShadow(shared, 0.34, {}, shared.walkerShadow));

  const resize = () => {
    renderer.setSize(canvas.clientWidth || 1, canvas.clientHeight || 1, false);
    camera.aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    camera.updateProjectionMatrix();
  };
  resize();
  await warmUp(renderer, scene, camera);

  return {
    resize,
    render(p) {
      turn.rotation.y = p.heading;
      rig.stride(p.phase, p.stride);
      rig.swingArms(p.phase, p.stride);
      rig.gesture(p.gesture, p.gestureWeight, p.t);
      rig.idle(p.t, p.phase, p.stride);
      rig.head.rotation.set(0.04, p.look * 0.55, p.look * -0.05);
      rig.face(p.blink, p.talking, p.t);
      renderer.render(scene, camera);
    },
    dispose() {
      disposeTree(scene);
      materials.dispose();
      Object.values(shared).forEach((m) => "dispose" in m && m.dispose());
      gradientMap.dispose();
      disposeRenderer(renderer);
    },
  };
}
