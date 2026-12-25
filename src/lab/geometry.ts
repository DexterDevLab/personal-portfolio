import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CircleGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Material,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { MaterialSet, SharedMaterials } from "./materials";

export type Xyz = [number, number, number];

export interface Placement {
  position?: Xyz;
  rotation?: Xyz;
  scale?: Xyz | number;
}

const tmpMatrix = new Matrix4();
const tmpPos = new Vector3();
const tmpQuat = new Quaternion();
const tmpScale = new Vector3();
const tmpEuler = new Euler();

export function placementMatrix(p: Placement = {}) {
  const [px, py, pz] = p.position ?? [0, 0, 0];
  const [rx, ry, rz] = p.rotation ?? [0, 0, 0];
  const s = p.scale ?? 1;
  const [sx, sy, sz] = typeof s === "number" ? [s, s, s] : s;
  tmpPos.set(px, py, pz);
  tmpQuat.setFromEuler(tmpEuler.set(rx, ry, rz));
  tmpScale.set(sx, sy, sz);
  return tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
}

// Rounded boxes have continuous normals, which the inverted-hull outline needs.
export const rbox = (w: number, h: number, d: number, r = 0.03) =>
  new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) / 2 - 0.001));
/** Rounder, smoother box for the robot's shells. */
export const soft = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 4, r);
export const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
export const cyl = (rt: number, rb: number, h: number, seg = 14) => new CylinderGeometry(rt, rb, h, seg);
export const sphere = (r: number, w = 14, h = 10) => new SphereGeometry(r, w, h);
export const plane = (w: number, h: number) => new PlaneGeometry(w, h);
export const circle = (r: number, seg = 20) => new CircleGeometry(r, seg);
export const torus = (r: number, tube: number) => new TorusGeometry(r, tube, 8, 18);

function roundedRect(w: number, h: number, r: number) {
  const s = new Shape();
  const x = w / 2;
  const y = h / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}
/** Flat rounded rectangle facing +z. */
export const pill = (w: number, h: number, r: number) => new ShapeGeometry(roundedRect(w, h, r), 6);
/** Rounded rectangle with thickness, front face at z = depth. */
export const slab = (w: number, h: number, depth: number, r: number) =>
  new ExtrudeGeometry(roundedRect(w, h, r), { depth, bevelEnabled: false, curveSegments: 6 });

const tmpColor = new Color();

/** Index every part (rounded boxes come without one) so they can be merged. */
function indexed(geometry: BufferGeometry) {
  if (!geometry.index) {
    geometry.setIndex([...Array(geometry.getAttribute("position").count).keys()]);
  }
  geometry.clearGroups();
  geometry.deleteAttribute("uv"); // solid colours only
  return geometry;
}

/**
 * Copy of a part for the inverted-hull outline. Hard edges have one normal
 * per face, which tears the hull open at every rim; here each corner gets the
 * sum of its faces' normals, so all faces move out by the same width and the
 * outline stays closed.
 */
function hullOf(geometry: BufferGeometry) {
  const hull = geometry.clone();
  hull.deleteAttribute("color");
  const pos = hull.getAttribute("position");
  const nor = hull.getAttribute("normal");
  const corners = new Map<string, Vector3[]>();
  const keys: string[] = [];
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    keys.push(key);
    const n = new Vector3().fromBufferAttribute(nor, i).normalize();
    const faces = corners.get(key);
    if (!faces) corners.set(key, [n]);
    else if (!faces.some((f) => f.dot(n) > 0.8)) faces.push(n);
  }
  const sum = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    sum.set(0, 0, 0);
    for (const f of corners.get(keys[i]!)!) sum.add(f);
    nor.setXYZ(i, sum.x, sum.y, sum.z);
  }
  return hull;
}

/**
 * Collects static parts and merges them into a single vertex-coloured mesh
 * (plus one outline hull), so a whole prop costs two draw calls however many
 * parts and colours it has.
 */
export class PartBuilder {
  private parts: { geometry: BufferGeometry; color: number }[] = [];

  constructor(private mats: MaterialSet) {}

  add(geometry: BufferGeometry, color: number, placement?: Placement) {
    indexed(geometry).applyMatrix4(placementMatrix(placement));
    const count = geometry.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    tmpColor.setHex(color);
    for (let i = 0; i < count; i++) tmpColor.toArray(colors, i * 3);
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    this.parts.push({ geometry, color });
    return this;
  }

  /** Merge and add to `group`; `outlineColors` limits which parts get an outline. */
  build(group: Group, outline?: Material, outlineColors?: Set<number>): Mesh | null {
    const hulls = outline ? this.parts.filter((p) => !outlineColors || outlineColors.has(p.color)).map((p) => hullOf(p.geometry)) : [];
    const merged = this.parts.length ? mergeGeometries(this.parts.map((p) => p.geometry), false) : null;
    this.parts.forEach((p) => p.geometry.dispose());
    this.parts = [];
    let mesh: Mesh | null = null;
    if (merged) {
      mesh = new Mesh(merged, this.mats.vertexColored());
      mesh.castShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
    const shell = hulls.length ? mergeGeometries(hulls, false) : null;
    hulls.forEach((g) => g.dispose());
    if (shell && outline) {
      const hull = new Mesh(shell, outline);
      hull.renderOrder = -1;
      hull.matrixAutoUpdate = false;
      group.add(hull);
    }
    return mesh;
  }
}

/** Dark soft disc under a prop. */
export function contactShadow(shared: SharedMaterials, radius: number, placement: Placement, material: Material = shared.shadow) {
  const m = new Mesh(circle(radius, 32), material);
  m.rotation.x = -Math.PI / 2;
  const [x, , z] = placement.position ?? [0, 0, 0];
  m.position.set(x, 0.005, z);
  if (placement.scale) {
    const s = placement.scale;
    if (typeof s === "number") m.scale.setScalar(s);
    else m.scale.set(s[0], s[2], 1);
  }
  return m;
}

/** Invisible generous hit target for raycasting. */
export function hitBox(w: number, h: number, d: number, placement: Placement) {
  const m = new Mesh(box(w, h, d));
  m.visible = false;
  const [x, y, z] = placement.position ?? [0, 0, 0];
  m.position.set(x, y, z);
  if (placement.rotation) m.rotation.set(...placement.rotation);
  return m;
}
