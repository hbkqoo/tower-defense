export interface Vec2 { x: number; z: number }
export interface PathSample extends Vec2 { dx: number; dz: number }

/** Arc-length parameterised centripetal Catmull-Rom curve on the ground plane. */
export class Path {
  readonly length: number;
  private readonly pts: Vec2[] = [];
  private readonly acc: number[] = [0];

  constructor(waypoints: readonly Vec2[], perSegment = 24) {
    if (waypoints.length < 2) throw new Error('path needs at least two waypoints');
    const w = [extrapolate(waypoints[1], waypoints[0]), ...waypoints, extrapolate(waypoints[waypoints.length - 2], waypoints[waypoints.length - 1])];
    for (let i = 1; i < w.length - 2; i++) {
      for (let k = 0; k < perSegment; k++) this.pts.push(centripetal(w[i - 1], w[i], w[i + 1], w[i + 2], k / perSegment));
    }
    this.pts.push({ ...waypoints[waypoints.length - 1] });
    for (let i = 1; i < this.pts.length; i++) this.acc.push(this.acc[i - 1] + Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].z - this.pts[i - 1].z));
    this.length = this.acc[this.acc.length - 1];
  }

  get points(): readonly Vec2[] { return this.pts; }

  at(distance: number): PathSample {
    const d = Math.min(Math.max(distance, 0), this.length);
    let lo = 0;
    let hi = this.acc.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (this.acc[mid] <= d) lo = mid; else hi = mid; }
    const a = this.pts[lo];
    const b = this.pts[hi];
    const seg = this.acc[hi] - this.acc[lo] || 1;
    const t = (d - this.acc[lo]) / seg;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: (b.x - a.x) / seg, dz: (b.z - a.z) / seg };
  }

  distanceTo(x: number, z: number): number { return this.nearest(x, z).away; }

  /** The point of the road next to this place: how far along the road it lies, and how far from the place. */
  nearest(x: number, z: number): { dist: number; away: number } {
    let best = { dist: 0, away: Infinity };
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1];
      const b = this.pts[i];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const t = Math.min(1, Math.max(0, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1)));
      const away = Math.hypot(x - a.x - vx * t, z - a.z - vz * t);
      if (away < best.away) best = { dist: this.acc[i - 1] + (this.acc[i] - this.acc[i - 1]) * t, away };
    }
    return best;
  }
}

function extrapolate(from: Vec2, through: Vec2): Vec2 {
  return { x: 2 * through.x - from.x, z: 2 * through.z - from.z };
}

function centripetal(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, u: number): Vec2 {
  const step = (a: Vec2, b: Vec2) => Math.max(1e-4, Math.sqrt(Math.hypot(b.x - a.x, b.z - a.z)));
  const t1 = step(p0, p1);
  const t2 = t1 + step(p1, p2);
  const t3 = t2 + step(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const mix = (a: Vec2, b: Vec2, ta: number, tb: number): Vec2 => {
    const k = (t - ta) / (tb - ta);
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
  };
  const a1 = mix(p0, p1, 0, t1);
  const a2 = mix(p1, p2, t1, t2);
  const a3 = mix(p2, p3, t2, t3);
  return mix(mix(a1, a2, 0, t2), mix(a2, a3, t1, t3), t1, t2);
}
