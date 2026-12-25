import { CanvasTexture, Group, MathUtils, SRGBColorSpace, Sprite, SpriteMaterial, Vector3 } from "three";
import { contactShadow } from "../geometry";
import type { Animator, BuildContext } from "./types";
import { GAIT_PER_UNIT, RobotRig } from "./robot-rig";

const WALK_SPEED = 0.55; // units per second
const TWO_PI = Math.PI * 2;

/**
 * The lab assistant in the room (its body is RobotRig). It walks a loop of
 * waypoints between the stations: turns first, then sets off, slows into each
 * stop, faces the visitor, talks and now and then waves. Its head follows what
 * the visitor hovers, and it points at the active station (sequences.ts).
 */
export class Robot {
  readonly group = new Group();
  private readonly rig: RobotRig;
  /** Yawed by sequences.ts when pointing. */
  readonly body: Group;
  readonly armLeft: Group;
  readonly armRight: Group;
  /** World-space point the head turns toward. */
  lookTarget = new Vector3(4, 1.2, 4);
  /** Set by sequences while a gesture is playing; the robot stands still. */
  busy = false;
  /** Walk the loop when true (overview); stops while a station is focused. */
  roaming = true;
  /** Thought-bubble lines while roaming; each must fit two short lines. */
  idleLines = [
    "Welcome to DexterDevLab!",
    "Want to build a project with me?",
    "Got a WordPress problem? Let's fix it.",
    "Need a new website? Let's talk.",
    "Drag to look around the lab.",
    "Client sites are on the shelves.",
    "The console runs Panda Central.",
  ];

  private readonly bubble: Sprite;
  private readonly bubbleCanvas: HTMLCanvasElement;
  private readonly bubbleTexture: CanvasTexture;
  private bubbleUntil = 0;
  private bubbleScale = 0;
  private lastLine = -1;

  private blinkAt = 2.5;
  private phase = 0;
  private stride = 0;
  private speed = 0;
  private path: Vector3[] = [];
  private segment = 0;
  private progress = 0;
  private pauseUntil = 0;
  private waveUntil = 0;
  private waveWeight = 0;
  // Requests made between frames, resolved against the animator's clock.
  private pendingBubble = 0;
  private pendingWave = 0;

  constructor(ctx: BuildContext) {
    const g = this.group;
    g.name = "robot";
    this.rig = new RobotRig(ctx);
    this.body = this.rig.body;
    this.armLeft = this.rig.armLeft;
    this.armRight = this.rig.armRight;
    g.add(this.body);

    // Thought bubble: a camera-facing sprite drawn on a canvas, hidden until say()
    this.bubbleCanvas = document.createElement("canvas");
    this.bubbleCanvas.width = 512;
    this.bubbleCanvas.height = 288;
    this.bubbleTexture = new CanvasTexture(this.bubbleCanvas);
    this.bubbleTexture.colorSpace = SRGBColorSpace;
    this.bubble = new Sprite(new SpriteMaterial({ map: this.bubbleTexture, transparent: true, depthWrite: false, toneMapped: false }));
    this.bubble.center.set(0.12, 0); // anchor near the bottom-left tail
    this.bubble.position.set(0.24, 1.78, 0);
    this.bubble.scale.set(0, 0, 1);
    this.bubble.renderOrder = 10;
    g.add(this.bubble);

    g.add(contactShadow(ctx.shared, 0.32, {}, ctx.shared.walkerShadow));
  }

  /** Show a cartoon thought bubble above the head for `seconds`. */
  say(text: string, seconds = 3.2) {
    this.drawBubble(text);
    this.pendingBubble = seconds;
  }

  /** Stop and wave for `seconds` (only while roaming). */
  wave(seconds = 2.2) {
    this.pendingWave = seconds;
  }

  private drawBubble(text: string) {
    const c = this.bubbleCanvas.getContext("2d");
    if (!c) return;
    const W = this.bubbleCanvas.width;
    const H = this.bubbleCanvas.height;
    c.clearRect(0, 0, W, H);
    c.font = `600 40px "Geist Mono", ui-monospace, monospace`;
    // Wrap into at most two lines
    const words = text.split(" ");
    const lines: string[] = [];
    let line = "";
    for (const w of words) {
      const probe = line ? `${line} ${w}` : w;
      if (c.measureText(probe).width > W - 120 && line) {
        lines.push(line);
        line = w;
      } else line = probe;
    }
    if (line) lines.push(line);
    const body = { x: 56, y: 16, w: W - 72, h: lines.length > 1 ? 190 : 140, r: 44 };
    const stroke = () => {
      c.lineWidth = 9;
      c.strokeStyle = "#24242a";
      c.fillStyle = "#fff8ec";
    };
    // Bubble body (cloud-like: rounded rect with bumps on top)
    stroke();
    c.beginPath();
    c.roundRect(body.x, body.y, body.w, body.h, body.r);
    c.fill();
    c.stroke();
    // Tail: two shrinking circles toward the head (bottom-left)
    for (const [x, y, r] of [
      [body.x + 28, body.y + body.h + 28, 20],
      [body.x - 4, body.y + body.h + 62, 11],
    ] as const) {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    // Cover the body stroke where the first tail circle overlaps, for a clean join
    c.fillStyle = "#fff8ec";
    c.beginPath();
    c.arc(body.x + 28, body.y + body.h + 28, 16, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#24242a";
    c.textAlign = "center";
    c.textBaseline = "middle";
    const cy = body.y + body.h / 2;
    lines.forEach((l, i) => c.fillText(l, body.x + body.w / 2, cy + (i - (lines.length - 1) / 2) * 50));
    this.bubbleTexture.needsUpdate = true;
  }

  /** Waypoints (world space, y ignored) the robot walks between in a loop. */
  setPath(points: Vector3[]) {
    this.path = points.map((p) => new Vector3(p.x, 0, p.z));
    this.segment = 0;
    this.progress = 0;
    if (this.path.length) this.group.position.copy(this.path[0]!);
  }

  /** Turn toward `dir`; returns how far off it still is (radians). */
  private faceToward(dir: Vector3, dt: number, lambda: number) {
    const delta = MathUtils.euclideanModulo(Math.atan2(dir.x, dir.z) - this.group.rotation.y + Math.PI, TWO_PI) - Math.PI;
    this.group.rotation.y += delta * (1 - Math.exp(-lambda * dt));
    return Math.abs(delta);
  }

  /** Advance along the loop; returns the wanted walking speed. */
  private walk(dt: number, t: number, dir: Vector3) {
    const a = this.path[this.segment]!;
    const b = this.path[(this.segment + 1) % this.path.length]!;
    const length = Math.max(0.001, a.distanceTo(b));
    const off = this.faceToward(dir.subVectors(b, a), dt, 4.5);
    const remaining = length * (1 - this.progress);
    this.progress += (this.speed * dt) / length;
    if (remaining < 0.03 || this.progress >= 1) {
      this.progress = 0;
      this.segment = (this.segment + 1) % this.path.length;
      this.group.position.copy(b);
      this.pauseUntil = t + 2.5 + Math.random() * 3;
      if (Math.random() < 0.7) {
        let i = Math.floor(Math.random() * this.idleLines.length);
        if (i === this.lastLine) i = (i + 1) % this.idleLines.length;
        this.lastLine = i;
        this.say(this.idleLines[i]!, 3);
        if (Math.random() < 0.4) this.wave();
      }
      return 0;
    }
    this.group.position.lerpVectors(a, b, this.progress);
    // Turn before setting off, and slow down into the stop
    return Math.max(0, Math.cos(Math.min(off, Math.PI / 2))) * MathUtils.clamp(remaining * 2.4, 0.1, WALK_SPEED);
  }

  animator(): Animator {
    const dir = new Vector3();
    const local = new Vector3();
    const { rig } = this;
    return {
      id: "robot",
      update: (dt, t) => {
        if (this.pendingBubble) {
          this.bubbleUntil = t + this.pendingBubble;
          this.pendingBubble = 0;
        }
        if (this.pendingWave) {
          this.waveUntil = t + this.pendingWave;
          this.pauseUntil = Math.max(this.pauseUntil, this.waveUntil + 0.8);
          this.pendingWave = 0;
        }
        const free = this.roaming && !this.busy;
        const walking = free && this.path.length > 1 && t >= this.pauseUntil;
        const wanted = walking ? this.walk(dt, t, dir) : 0;
        this.speed = MathUtils.damp(this.speed, wanted, 7, dt);
        if (!walking && free) this.faceToward(dir.subVectors(this.lookTarget, this.group.position), dt, 2.6);

        this.phase += this.speed * GAIT_PER_UNIT * dt;
        this.stride = MathUtils.damp(this.stride, Math.min(1, this.speed / (WALK_SPEED * 0.8)), 10, dt);
        rig.stride(this.phase, this.stride);
        rig.idle(t, this.phase, this.stride);
        this.waveWeight = MathUtils.damp(this.waveWeight, free && t < this.waveUntil ? 1 : 0, 8, dt);
        if (free) {
          rig.swingArms(this.phase, this.stride);
          rig.gesture("wave", this.waveWeight, t);
        } else {
          // sequences.ts owns the shoulders while a station is focused
          rig.straightenArms(1 - Math.exp(-8 * dt));
        }

        // Head tracks the look target (damped), within a comfortable range
        const { head } = rig;
        head.parent!.worldToLocal(local.copy(this.lookTarget)).sub(head.position);
        const yaw = MathUtils.clamp(Math.atan2(local.x, local.z), -1.1, 1.1);
        const pitch = MathUtils.clamp(-Math.atan2(local.y, Math.hypot(local.x, local.z)), -0.35, 0.3);
        head.rotation.y = MathUtils.damp(head.rotation.y, yaw, 4, dt);
        head.rotation.x = MathUtils.damp(head.rotation.x, pitch, 4, dt);

        if (t > this.blinkAt + 0.16) this.blinkAt = t + 2.2 + Math.random() * 3;
        const lid = t < this.blinkAt ? 1 : Math.abs((t - this.blinkAt) / 0.08 - 1);
        const talking = t < this.bubbleUntil;
        rig.face(Math.min(1, lid), talking, t);

        // Thought bubble: pop in, hold, shrink away
        this.bubbleScale = MathUtils.damp(this.bubbleScale, talking ? 1 : 0, talking ? 14 : 10, dt);
        const s = this.bubbleScale < 0.01 ? 0 : this.bubbleScale;
        this.bubble.scale.set(1.5 * s, 0.84 * s, 1);
        this.bubble.visible = s > 0;
        return true;
      },
    };
  }
}
