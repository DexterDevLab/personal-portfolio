import { Group } from "three";
import { PALETTE, ROOM } from "../config";
import { PartBuilder, cyl, rbox } from "../geometry";
import type { Animator, BuildContext } from "./types";

/**
 * Ceiling-mounted mechanical arm above the repair bench: a trolley on the
 * rail, a yaw joint, an upper segment, an elbow and a two-finger claw.
 * Sways gently when idle; sequences.ts drives it during the repair.
 */
export class MechArm {
  readonly group = new Group();
  readonly yaw = new Group();
  readonly elbow = new Group();
  readonly wrist = new Group();
  busy = false;

  constructor(ctx: BuildContext, x: number, z: number) {
    const g = this.group;
    g.name = "arm";
    g.position.set(x, ROOM.height - 0.1, z);

    const parts = new PartBuilder(ctx.makeMaterials());
    const { outline } = ctx.shared;
    parts.add(rbox(0.3, 0.16, 0.22, 0.04), PALETTE.charcoal, { position: [0, -0.1, 0] }).build(g, outline);

    this.yaw.position.y = -0.18;
    g.add(this.yaw);
    parts
      .add(cyl(0.09, 0.09, 0.12, 16), PALETTE.orange)
      .add(rbox(0.1, 0.9, 0.1, 0.04), PALETTE.metal, { position: [0, -0.5, 0] })
      .build(this.yaw, outline);

    this.elbow.position.y = -0.95;
    this.yaw.add(this.elbow);
    parts
      .add(cyl(0.08, 0.08, 0.14, 16), PALETTE.orange, { rotation: [0, 0, Math.PI / 2] })
      .add(rbox(0.08, 0.7, 0.08, 0.03), PALETTE.metal, { position: [0, -0.38, 0] })
      .build(this.elbow, outline);

    this.wrist.position.y = -0.74;
    this.elbow.add(this.wrist);
    parts
      .add(rbox(0.16, 0.08, 0.12, 0.03), PALETTE.charcoal)
      .add(rbox(0.04, 0.14, 0.08, 0.015), PALETTE.teal, { position: [-0.06, -0.1, 0] })
      .add(rbox(0.04, 0.14, 0.08, 0.015), PALETTE.teal, { position: [0.06, -0.1, 0] })
      .build(this.wrist, outline);
    // It sways, so it is left out of the room's one-off shadow map
    g.traverse((o) => (o.castShadow = false));

    // Resting pose: tucked up a little
    this.elbow.rotation.x = 0.5;
  }

  animator(): Animator {
    return {
      id: "armSway",
      update: (_dt, t) => {
        if (this.busy) return false;
        this.yaw.rotation.y = Math.sin(t * 0.5) * 0.18;
        this.elbow.rotation.x = 0.5 + Math.sin(t * 0.7 + 1) * 0.08;
        return true;
      },
    };
  }
}
