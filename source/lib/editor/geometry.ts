import type { Box, Handle, Point, SceneElement } from "./types";

export function uid() {
  return crypto.randomUUID();
}

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function expand(box: Box, pad: number): Box {
  return {
    x: box.x - pad,
    y: box.y - pad,
    width: box.width + pad * 2,
    height: box.height + pad * 2,
  };
}

export function inBox(point: Point, box: Box) {
  return (
    point.x >= box.x &&
    point.y >= box.y &&
    point.x <= box.x + box.width &&
    point.y <= box.y + box.height
  );
}

export function containsBox(outer: Box, inner: Box) {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

export function inEllipse(point: Point, box: Box) {
  if (box.width <= 0 || box.height <= 0) return false;
  const dx = (point.x - (box.x + box.width / 2)) / (box.width / 2);
  const dy = (point.y - (box.y + box.height / 2)) / (box.height / 2);
  return dx * dx + dy * dy <= 1;
}

export function inDiamond(point: Point, box: Box) {
  if (box.width <= 0 || box.height <= 0) return false;
  const dx = Math.abs(point.x - (box.x + box.width / 2)) / (box.width / 2);
  const dy = Math.abs(point.y - (box.y + box.height / 2)) / (box.height / 2);
  return dx + dy <= 1;
}

export function distanceToSegment(point: Point, start: Point, end: Point) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = dx * dx + dy * dy;
  if (length === 0) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = clamp(
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / length,
    0,
    1,
  );
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

export function boundsOfPoints(points: Point[]): Box {
  if (!points.length) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

/** Radius measured in canvas pixels along each edge. */
export function maxCornerRadius(element: SceneElement) {
  if (element.type === "rect") return Math.min(Math.abs(element.width), Math.abs(element.height)) / 2;
  if (element.type === "diamond") return Math.hypot(element.width, element.height) / 4;
  return 0;
}

export function elementBounds(element: SceneElement): Box {
  if (element.type === "line" || element.type === "arrow" || element.type === "draw") {
    const bounds = boundsOfPoints(element.points);
    if (element.type === "arrow") return expand(bounds, 10 + element.strokeWidth * 3);
    if (element.type === "draw") return expand(bounds, Math.max(4, element.strokeWidth * 2));
    return bounds;
  }
  const width = element.width;
  const height = element.height;
  return {
    x: width < 0 ? element.x + width : element.x,
    y: height < 0 ? element.y + height : element.y,
    width: Math.abs(width),
    height: Math.abs(height),
  };
}

export function elementsBounds(elements: SceneElement[]): Box | null {
  if (!elements.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const element of elements) {
    const bounds = elementBounds(element);
    minX = Math.min(minX, bounds.x);
    minY = Math.min(minY, bounds.y);
    maxX = Math.max(maxX, bounds.x + bounds.width);
    maxY = Math.max(maxY, bounds.y + bounds.height);
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export const MAX_LINE_NODES = 24;

function cubicPoint(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

function segmentControls(points: Point[], index: number) {
  const p0 = points[index];
  const p3 = points[index + 1];
  const prev = points[index - 1] ?? p0;
  const next = points[index + 2] ?? p3;
  return {
    p0,
    p1: { x: p0.x + (p3.x - prev.x) / 6, y: p0.y + (p3.y - prev.y) / 6 },
    p2: { x: p3.x + (p0.x - next.x) / 6, y: p3.y + (p0.y - next.y) / 6 },
    p3,
  };
}

export function segmentMidpoint(points: Point[], index: number): Point {
  const start = points[index];
  const end = points[index + 1];
  if (!start || !end) return start ?? end ?? { x: 0, y: 0 };
  if (points.length < 3) return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const { p0, p1, p2, p3 } = segmentControls(points, index);
  return cubicPoint(p0, p1, p2, p3, 0.5);
}

export function endTangent(points: Point[]): Point {
  if (points.length < 2) return { x: 1, y: 0 };
  if (points.length === 2) return { x: points[1].x - points[0].x, y: points[1].y - points[0].y };
  const { p2, p3 } = segmentControls(points, points.length - 2);
  return { x: p3.x - p2.x, y: p3.y - p2.y };
}

export function curveSamples(points: Point[], steps = 8): Point[] {
  if (points.length < 3) return points.map((point) => ({ ...point }));
  const samples: Point[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const { p0, p1, p2, p3 } = segmentControls(points, index);
    for (let step = 0; step < steps; step += 1) samples.push(cubicPoint(p0, p1, p2, p3, step / steps));
  }
  const last = points[points.length - 1];
  samples.push({ x: last.x, y: last.y });
  return samples;
}

export function hitsElement(element: SceneElement, point: Point, slop: number) {
  if (element.type === "line" || element.type === "arrow") {
    const samples = element.points.length > 2 ? curveSamples(element.points) : element.points;
    const reach = slop + element.strokeWidth;
    for (let index = 1; index < samples.length; index += 1) {
      if (distanceToSegment(point, samples[index - 1], samples[index]) <= reach) return true;
    }
    return false;
  }
  if (element.type === "draw") {
    const points = element.points;
    const reach = slop + element.strokeWidth * 1.4;
    if (points.length === 1) {
      return Math.hypot(point.x - points[0].x, point.y - points[0].y) <= reach;
    }
    for (let index = 1; index < points.length; index += 1) {
      if (distanceToSegment(point, points[index - 1], points[index]) <= reach) return true;
    }
    return false;
  }
  const bounds = expand(elementBounds(element), slop);
  if (element.type === "ellipse") return inEllipse(point, bounds);
  if (element.type === "diamond") return inDiamond(point, bounds);
  if (element.type === "rect" && element.cornerRadius) {
    const r = Math.min(element.cornerRadius, maxCornerRadius(element)) + slop;
    const x = clamp(point.x, bounds.x + r, bounds.x + bounds.width - r);
    const y = clamp(point.y, bounds.y + r, bounds.y + bounds.height - r);
    return Math.hypot(point.x - x, point.y - y) <= r;
  }
  return inBox(point, bounds);
}

export function cloneElement(element: SceneElement): SceneElement {
  if (element.type === "line" || element.type === "arrow" || element.type === "draw") {
    return { ...element, points: element.points.map((point) => ({ ...point })) };
  }
  return { ...element };
}

export function cloneElements(elements: SceneElement[]) {
  return elements.map(cloneElement);
}

export function translateElement(element: SceneElement, dx: number, dy: number) {
  element.x += dx;
  element.y += dy;
  if (element.type === "line" || element.type === "arrow" || element.type === "draw") {
    for (const point of element.points) {
      point.x += dx;
      point.y += dy;
    }
  }
}

export function scaleElement(start: SceneElement, from: Box, to: Box): SceneElement {
  const next = cloneElement(start);
  if (next.type === "line" || next.type === "arrow" || next.type === "draw") {
    if (start.type !== "line" && start.type !== "arrow" && start.type !== "draw") return next;
    next.points = start.points.map((point) => mapPoint(point, from, to));
    const bounds = boundsOfPoints(next.points);
    next.x = bounds.x;
    next.y = bounds.y;
    next.width = bounds.width;
    next.height = bounds.height;
    return next;
  }
  const a = mapPoint({ x: start.x, y: start.y }, from, to);
  const b = mapPoint({ x: start.x + start.width, y: start.y + start.height }, from, to);
  next.x = Math.min(a.x, b.x);
  next.y = Math.min(a.y, b.y);
  next.width = Math.max(8, Math.abs(b.x - a.x));
  next.height = Math.max(8, Math.abs(b.y - a.y));
  if (next.type === "text" && start.type === "text") {
    const scale = to.height / Math.max(from.height, 1);
    next.fontSize = Math.max(12, Math.min(240, start.fontSize * scale));
  }
  return next;
}

export function mapPoint(point: Point, from: Box, to: Box): Point {
  const sx = from.width < 0.001 ? 0.5 : (point.x - from.x) / from.width;
  const sy = from.height < 0.001 ? 0.5 : (point.y - from.y) / from.height;
  return {
    ...point,
    x: to.x + sx * to.width,
    y: to.y + sy * to.height,
  };
}

export function constrainAngle(origin: Point, point: Point): Point {
  const angle = Math.atan2(point.y - origin.y, point.x - origin.x);
  const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
  const distance = Math.hypot(point.x - origin.x, point.y - origin.y);
  return {
    x: origin.x + Math.cos(snapped) * distance,
    y: origin.y + Math.sin(snapped) * distance,
  };
}

export function resizeBox(
  start: Box,
  handle: Handle,
  pointer: Point,
  ratio: number | null,
): Box {
  const right = start.x + start.width;
  const bottom = start.y + start.height;
  let x = start.x;
  let y = start.y;
  let width = start.width;
  let height = start.height;

  if (handle.includes("e")) width = pointer.x - start.x;
  if (handle.includes("s")) height = pointer.y - start.y;
  if (handle.includes("w")) {
    width = right - pointer.x;
    x = pointer.x;
  }
  if (handle.includes("n")) {
    height = bottom - pointer.y;
    y = pointer.y;
  }

  const corner = handle === "nw" || handle === "ne" || handle === "sw" || handle === "se";
  if (ratio && ratio > 0 && corner) {
    const absoluteWidth = Math.abs(width);
    const absoluteHeight = Math.abs(height);
    if (absoluteWidth / ratio >= absoluteHeight) {
      height = Math.sign(height || 1) * (absoluteWidth / ratio);
    } else {
      width = Math.sign(width || 1) * (absoluteHeight * ratio);
    }
    x = handle.includes("w") ? right - width : start.x;
    y = handle.includes("n") ? bottom - height : start.y;
  }

  if (width < 0) {
    x += width;
    width = -width;
  }
  if (height < 0) {
    y += height;
    height = -height;
  }

  return {
    x,
    y,
    width: Math.max(8, width),
    height: Math.max(8, height),
  };
}

export function simplifyPoints(points: Point[], epsilon: number) {
  if (points.length < 3) return points.map((point) => ({ ...point }));
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const next = stack.pop();
    if (!next) break;
    const [start, end] = next;
    let maxDistance = 0;
    let index = -1;
    for (let cursor = start + 1; cursor < end; cursor += 1) {
      const distance = distanceToSegment(points[cursor], points[start], points[end]);
      if (distance > maxDistance) {
        maxDistance = distance;
        index = cursor;
      }
    }
    if (index !== -1 && maxDistance > epsilon) {
      keep[index] = true;
      stack.push([start, index], [index, end]);
    }
  }
  return points.filter((_, index) => keep[index]).map((point) => ({ ...point }));
}

export function screenToWorld(screen: Point, view: { x: number; y: number; zoom: number }): Point {
  return {
    x: (screen.x - view.x) / view.zoom,
    y: (screen.y - view.y) / view.zoom,
  };
}

export function worldToScreen(world: Point, view: { x: number; y: number; zoom: number }): Point {
  return {
    x: world.x * view.zoom + view.x,
    y: world.y * view.zoom + view.y,
  };
}

export function handlePositions(box: Box, view: { x: number; y: number; zoom: number }) {
  const start = worldToScreen({ x: box.x, y: box.y }, view);
  const end = worldToScreen({ x: box.x + box.width, y: box.y + box.height }, view);
  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  return {
    nw: { x: start.x, y: start.y },
    n: { x: midX, y: start.y },
    ne: { x: end.x, y: start.y },
    e: { x: end.x, y: midY },
    se: { x: end.x, y: end.y },
    s: { x: midX, y: end.y },
    sw: { x: start.x, y: end.y },
    w: { x: start.x, y: midY },
  } satisfies Record<Handle, Point>;
}

export function sameElements(left: SceneElement[], right: SceneElement[]) {
  return JSON.stringify(left) === JSON.stringify(right);
}
