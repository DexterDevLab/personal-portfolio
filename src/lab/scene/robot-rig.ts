import { Group, MathUtils, Mesh, TorusGeometry } from "three";
import { PALETTE } from "../config";
import { PartBuilder, cyl, pill, rbox, slab, soft, sphere } from "../geometry";
import { buildEmblem, type Emblem } from "./emblem";
import type { RigContext } from "./types";

/** Hip to sole, scene units. */
const LEG = 0.47;
/** Largest leg swing either side of vertical, radians. */
const STRIDE_ANGLE = 0.42;
/** Gait phase (radians) per unit walked, so planted feet don't slide. */
export const GAIT_PER_UNIT = (Math.PI * 2) / (4 * LEG * Math.sin(STRIDE_ANGLE));

const ARM_REST_Z = 0.14;

export type Gesture = "wave" | "present";

/**
 * The lab assistant's body, about 1.7 units tall, feet at y = 0, facing +z.
 * Jointed at hips, knees, ankles, shoulders, elbows, neck and antenna; each
 * joint is one merged mesh plus its outline. Only poses live here: what the
 * robot does is decided by its owner (the room's Robot, or the page robot).
 */
export class RobotRig {
  /** Everything; drops slightly mid-stride so the feet stay on the floor. */
  readonly body = new Group();
  /** Above the hips: twists with the stride and breathes. */
  readonly torso = new Group();
  readonly head = new Group();
  readonly armLeft = new Group();
  readonly armRight = new Group();
  readonly emblem: Emblem;
  private readonly elbowLeft = new Group();
  private readonly elbowRight = new Group();
  private readonly legs: { hip: Group; knee: Group; ankle: Group }[];
  private readonly antenna = new Group();
  private readonly eyes: Mesh[];
  private readonly mouth: Mesh;

  constructor(ctx: RigContext) {
    const mats = ctx.makeMaterials();
    const { outline } = ctx.shared;
    const parts = new PartBuilder(mats);

    // ----- legs -----
    this.legs = [-1, 1].map((side) => {
      const hip = new Group();
      hip.position.set(side * 0.115, LEG, 0);
      parts
        .add(cyl(0.056, 0.05, 0.2, 14), PALETTE.metal, { position: [0, -0.1, 0] })
        .add(sphere(0.06, 14, 10), PALETTE.teal, { position: [0, -0.2, 0] })
        .build(hip, outline);
      const knee = new Group();
      knee.position.y = -0.2;
      parts.add(cyl(0.046, 0.06, 0.15, 14), PALETTE.metal, { position: [0, -0.09, 0] }).build(knee, outline);
      const ankle = new Group();
      ankle.position.y = -0.17;
      parts
        .add(soft(0.18, 0.1, 0.27, 0.045), PALETTE.teal, { position: [0, -0.035, 0.035] })
        .add(rbox(0.19, 0.035, 0.285, 0.015), PALETTE.charcoalLight, { position: [0, -0.0825, 0.035] })
        .build(ankle, outline);
      knee.add(ankle);
      hip.add(knee);
      this.body.add(hip);
      return { hip, knee, ankle };
    });

    // ----- torso: shell, belt, collar, backpack -----
    parts
      .add(rbox(0.34, 0.12, 0.26, 0.05), PALETTE.charcoalLight, { position: [0, 0.5, 0] })
      .add(soft(0.5, 0.46, 0.38, 0.13), PALETTE.robot, { position: [0, 0.77, 0] })
      .add(rbox(0.44, 0.055, 0.34, 0.025), PALETTE.teal, { position: [0, 0.555, 0] })
      .add(sphere(0.022, 10, 8), PALETTE.orange, { position: [0.14, 0.645, 0.178] })
      .add(cyl(0.11, 0.13, 0.04, 18), PALETTE.teal, { position: [0, 1.005, 0] })
      .add(cyl(0.075, 0.075, 0.08, 14), PALETTE.metalDark, { position: [0, 1.05, 0] })
      .add(soft(0.34, 0.33, 0.14, 0.05), PALETTE.teal, { position: [0, 0.79, -0.235] })
      .add(rbox(0.2, 0.03, 0.02, 0.008), PALETTE.cream, { position: [0, 0.86, -0.306] })
      .add(rbox(0.2, 0.03, 0.02, 0.008), PALETTE.cream, { position: [0, 0.8, -0.306] })
      .add(sphere(0.026, 10, 8), PALETTE.orange, { position: [0, 0.715, -0.302] })
      .build(this.torso, outline, new Set([PALETTE.charcoalLight, PALETTE.robot, PALETTE.teal]));
    // The logo's symbol printed on the flat part of the chest
    this.emblem = buildEmblem(ctx, 0.21);
    this.emblem.group.position.set(0, 0.79, 0.193);
    this.torso.add(this.emblem.group);
    this.body.add(this.torso);

    // ----- head: helmet, face display, ear discs, antenna -----
    this.head.position.y = 1.08; // pivot at the neck
    parts
      .add(soft(0.58, 0.43, 0.46, 0.16), PALETTE.robot, { position: [0, 0.225, 0] })
      .add(slab(0.46, 0.28, 0.1, 0.1), PALETTE.charcoal, { position: [0, 0.225, 0.145] })
      .add(cyl(0.09, 0.09, 0.07, 18), PALETTE.teal, { position: [-0.3, 0.225, 0], rotation: [0, 0, Math.PI / 2] })
      .add(cyl(0.09, 0.09, 0.07, 18), PALETTE.teal, { position: [0.3, 0.225, 0], rotation: [0, 0, Math.PI / 2] })
      .add(cyl(0.045, 0.045, 0.02, 14), PALETTE.cream, { position: [-0.342, 0.225, 0], rotation: [0, 0, Math.PI / 2] })
      .add(cyl(0.045, 0.045, 0.02, 14), PALETTE.cream, { position: [0.342, 0.225, 0], rotation: [0, 0, Math.PI / 2] })
      .build(this.head, outline, new Set([PALETTE.robot, PALETTE.teal]));
    const eye = pill(0.072, 0.115, 0.036);
    this.eyes = [-0.105, 0.105].map((x) => {
      const m = new Mesh(eye, ctx.shared.face);
      m.position.set(x, 0.25, 0.248);
      this.head.add(m);
      return m;
    });
    this.mouth = new Mesh(new TorusGeometry(0.042, 0.011, 6, 14, Math.PI), ctx.shared.face);
    this.mouth.rotation.z = Math.PI; // the arc's open side up: a smile
    this.mouth.position.set(0, 0.175, 0.248);
    this.head.add(this.mouth);

    this.antenna.position.y = 0.43;
    parts
      .add(cyl(0.035, 0.05, 0.04, 12), PALETTE.metalDark, { position: [0, 0.01, 0] })
      .add(cyl(0.013, 0.016, 0.14, 8), PALETTE.metalDark, { position: [0, 0.08, 0] })
      .add(sphere(0.045, 14, 10), PALETTE.orange, { position: [0, 0.17, 0] })
      .build(this.antenna, outline);
    this.head.add(this.antenna);
    this.torso.add(this.head);

    // ----- arms -----
    const buildArm = (side: 1 | -1, shoulder: Group, elbow: Group) => {
      shoulder.position.set(side * 0.315, 0.905, 0);
      shoulder.rotation.z = side * ARM_REST_Z;
      parts
        .add(sphere(0.075, 16, 12), PALETTE.teal)
        .add(cyl(0.04, 0.038, 0.16, 12), PALETTE.metal, { position: [0, -0.11, 0] })
        .add(sphere(0.046, 12, 10), PALETTE.metalDark, { position: [0, -0.19, 0] })
        .build(shoulder, outline);
      elbow.position.y = -0.19;
      parts
        .add(cyl(0.048, 0.068, 0.16, 16), PALETTE.robot, { position: [0, -0.1, 0] })
        .add(cyl(0.074, 0.074, 0.03, 16), PALETTE.teal, { position: [0, -0.18, 0] })
        .add(sphere(0.052, 12, 10), PALETTE.metal, { position: [0, -0.215, 0] })
        .add(soft(0.036, 0.085, 0.045, 0.016), PALETTE.metal, { position: [side * 0.036, -0.275, 0.012], rotation: [0, 0, side * 0.15] })
        .add(soft(0.036, 0.085, 0.045, 0.016), PALETTE.metal, { position: [side * -0.012, -0.28, 0.012] })
        .add(soft(0.032, 0.065, 0.036, 0.014), PALETTE.metal, { position: [side * -0.06, -0.245, 0.03], rotation: [0, 0, side * -0.55] })
        .build(elbow, outline);
      shoulder.add(elbow);
      this.torso.add(shoulder);
    };
    buildArm(-1, this.armLeft, this.elbowLeft);
    buildArm(1, this.armRight, this.elbowRight);

    // The robot moves, so it is left out of the room's one-off shadow map.
    this.body.traverse((o) => (o.castShadow = false));
  }

  /** Legs, hips and torso twist at gait `phase`; `amount` 0 = standing, 1 = full stride. */
  stride(phase: number, amount: number) {
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const swing = s * STRIDE_ANGLE * amount;
    this.legs.forEach(({ hip, knee, ankle }, i) => {
      const dir = i === 0 ? 1 : -1;
      hip.rotation.x = swing * dir;
      // The knee folds only while its leg travels forward
      knee.rotation.x = Math.max(0, -c * dir) * 0.85 * amount;
      ankle.rotation.x = -(hip.rotation.x + knee.rotation.x) * 0.75;
    });
    this.body.position.y = -LEG * (1 - Math.cos(swing));
    this.torso.rotation.y = s * 0.13 * amount;
    this.torso.rotation.z = c * 0.045 * amount;
    this.torso.rotation.x = 0.06 * amount;
  }

  /** Arms counter-swing with the stride, elbows bent a little. */
  swingArms(phase: number, amount: number) {
    const s = Math.sin(phase) * 0.55 * amount;
    this.armLeft.rotation.set(-s, 0, -ARM_REST_Z);
    this.armRight.rotation.set(s, 0, ARM_REST_Z);
    this.elbowLeft.rotation.set(-0.18 - amount * 0.3 - Math.max(0, s) * 0.5, 0, 0);
    this.elbowRight.rotation.set(-0.18 - amount * 0.3 - Math.max(0, -s) * 0.5, 0, 0);
  }

  /** Straighten the elbows by `k` (0–1); used while the arms are pointing. */
  straightenArms(k: number) {
    for (const e of [this.elbowLeft, this.elbowRight]) {
      e.rotation.x *= 1 - k;
      e.rotation.z *= 1 - k;
    }
  }

  /** Blend the right arm into a gesture; call after swingArms(). */
  gesture(kind: Gesture, weight: number, t: number) {
    if (weight <= 0.001) return;
    const arm = this.armRight.rotation;
    const elbow = this.elbowRight.rotation;
    const [z, ex, ez] = kind === "wave" ? [2.35, 0, 0.35 + Math.sin(t * 10) * 0.42] : [1.35, 0, 0.18 + Math.sin(t * 3) * 0.06];
    arm.x = MathUtils.lerp(arm.x, 0, weight);
    arm.z = MathUtils.lerp(arm.z, z, weight);
    elbow.x = MathUtils.lerp(elbow.x, ex, weight);
    elbow.z = MathUtils.lerp(elbow.z, ez, weight);
  }

  /** Small life signs: breathing, the antenna's sway, the emblem's lights. */
  idle(t: number, phase: number, amount: number) {
    this.torso.position.y = Math.sin(t * 1.8) * 0.006 * (1 - amount);
    this.antenna.rotation.x = Math.sin(phase * 2) * 0.16 * amount;
    this.antenna.rotation.z = Math.sin(t * 1.7) * 0.05 + Math.sin(phase) * 0.1 * amount;
    this.emblem.update(t);
  }

  /** `open` 0–1 for the eyelids; `talking` makes the mouth move. */
  face(open: number, talking: boolean, t: number) {
    for (const e of this.eyes) e.scale.y = Math.max(0.08, open);
    this.mouth.scale.y = talking ? 0.75 + Math.abs(Math.sin(t * 9)) * 0.75 : 1;
  }
}
