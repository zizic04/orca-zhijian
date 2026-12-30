import { distanceToSegment, elementBounds, hitsElement, uid } from "./geometry";
import type { Box, Point, SceneElement } from "./types";

type Span = [number, number];

// Return the interval along AB covered by a round eraser swept from P to Q.
// Clip against the strip and both circular ends so even two-point lines split
// at the actual boundary, regardless of the pointer event rate.
function covered(a: Point, b: Point, p: Point, q: Point, radius: number): Span | null {
  const dx = b.x - a.x, dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  if (!length2) return distanceToSegment(a, p, q) <= radius ? [0, 1] : null;
  let lo = Infinity, hi = -Infinity;
  function cap(center: Point) {
    const x = center.x - a.x, y = center.y - a.y;
    const discriminant = radius * radius * length2 - (x * dy - y * dx) ** 2;
    if (discriminant <= 0) return;
    const mid = (x * dx + y * dy) / length2;
    const half = Math.sqrt(discriminant) / length2;
    lo = Math.min(lo, mid - half);
    hi = Math.max(hi, mid + half);
  }
  cap(p);
  const sx = q.x - p.x, sy = q.y - p.y;
  const length = Math.hypot(sx, sy);
  if (length) {
    cap(q);
    const x = a.x - p.x, y = a.y - p.y;
    let enter = 0, exit = 1;
    function axis(origin: number, slope: number, lower: number, upper: number) {
      if (!slope) return lower <= origin && origin <= upper;
      const first = (lower - origin) / slope, last = (upper - origin) / slope;
      enter = Math.max(enter, Math.min(first, last));
      exit = Math.min(exit, Math.max(first, last));
      return enter < exit;
    }
    if (axis(x * sx + y * sy, dx * sx + dy * sy, 0, length * length) &&
        axis(x * sy - y * sx, dx * sy - dy * sx, -radius * length, radius * length)) {
      lo = Math.min(lo, enter);
      hi = Math.max(hi, exit);
    }
  }
  lo = Math.max(0, lo);
  hi = Math.min(1, hi);
  return hi - lo > 1e-9 ? [lo, hi] : null;
}

function interpolate(a: Point, b: Point, t: number): Point {
  const point: Point = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  if (a.pressure !== undefined && b.pressure !== undefined) {
    point.pressure = a.pressure + (b.pressure - a.pressure) * t;
  }
  return point;
}

// Keep unmodified elements and their caches intact. A split retains the
// original id on the first piece and the original layer order on every piece.
function cutInk(element: SceneElement, p: Point, q: Point, radius: number): SceneElement[] | null {
  if (element.type !== "draw") return null;
  const { points } = element;
  if (points.length <= 1) {
    return points.length && distanceToSegment(points[0], p, q) <= radius ? [] : null;
  }
  const pieces: SceneElement[] = [];
  let start = 0;
  let edge: Point | undefined;
  function keep(end: number, last?: Point) {
    const line = points.slice(start, end);
    if (edge) line.unshift(edge);
    if (last) line.push(last);
    if (line.length < 2) return;
    const piece = { ...element, id: pieces.length ? uid() : element.id, points: line };
    Object.assign(piece, elementBounds(piece));
    pieces.push(piece);
  }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const span = covered(a, b, p, q, radius);
    if (!span) continue;
    const [from, to] = span;
    if (from > 0) keep(i, interpolate(a, b, from));
    else if (start < i) keep(i);
    start = i;
    edge = to < 1 ? interpolate(a, b, to) : undefined;
  }
  if (!start) return null;
  keep(points.length);
  return pieces;
}

export class EraserSweep {
  private bounds = new WeakMap<SceneElement, Box>();
  constructor(public last: Point) {}

  private near(item: SceneElement, point: Point, radius: number) {
    // A curved connector may extend beyond the box of its control points.
    if (item.type === "line" || item.type === "arrow") return true;
    let box = this.bounds.get(item);
    if (!box) {
      box = elementBounds(item);
      this.bounds.set(item, box);
    }
    return Math.max(this.last.x, point.x) + radius >= box.x &&
      Math.min(this.last.x, point.x) - radius <= box.x + box.width &&
      Math.max(this.last.y, point.y) + radius >= box.y &&
      Math.min(this.last.y, point.y) - radius <= box.y + box.height;
  }

  partial(items: SceneElement[], point: Point, radius: number) {
    let next: SceneElement[] | undefined;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const pieces = item.type === "draw" && this.near(item, point, radius)
        ? cutInk(item, this.last, point, radius)
        : null;
      if (pieces) {
        next ??= items.slice(0, i);
        next.push(...pieces);
      } else next?.push(item);
    }
    this.last = point;
    return next ?? items;
  }

  mark(items: SceneElement[], point: Point, radius: number, marks: Map<string, number>, restore: boolean, now: number) {
    const candidates = items.filter(item => this.near(item, point, radius)).reverse();
    const distance = Math.hypot(point.x - this.last.x, point.y - this.last.y);
    const steps = Math.max(1, Math.ceil(distance / radius));
    for (let i = 1; i <= steps; i++) {
      const here = interpolate(this.last, point, i / steps);
      // A stationary pointer must never drill through a stack of drawings.
      const hit = candidates.find(item => (!restore || marks.has(item.id)) && hitsElement(item, here, radius));
      if (!hit) continue;
      if (restore) marks.delete(hit.id);
      else if (!marks.has(hit.id)) marks.set(hit.id, now);
    }
    this.last = point;
  }
}
