import { distanceToSegment, elementBounds } from "./geometry";
import type { Point, SceneElement } from "./types";

export function recognizeDraw(element: SceneElement): SceneElement | null {
  if (element.type !== "draw" || element.points.length < 6) return null;
  const bounds = elementBounds(element);
  const diagonal = Math.hypot(bounds.width, bounds.height);
  if (diagonal < 12 || bounds.width < 8 || bounds.height < 8) return null;
  const start = element.points[0];
  const end = element.points[element.points.length - 1];
  const closed = Math.hypot(end.x - start.x, end.y - start.y) < diagonal * 0.2;
  if (!closed) {
    const error = average(element.points, (point) => distanceToSegment(point, start, end)) / diagonal;
    if (error > 0.08) return null;
    const hooked = endHook(element.points);
    return {
      ...boxless(element),
      type: hooked ? "arrow" : "line",
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
      points: [
        { x: start.x, y: start.y },
        { x: end.x, y: end.y },
      ],
    };
  }
  const ellipseError = average(element.points, (point) => ellipseDistance(point, bounds));
  const rectError = average(element.points, (point) => rectDistance(point, bounds));
  const kind = rectError < ellipseError * 0.82 && rectError < 0.2 ? "rect" : ellipseError < 0.34 ? "ellipse" : null;
  if (!kind) return null;
  return {
    ...boxless(element),
    type: kind,
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
  };
}

function boxless(element: SceneElement) {
  return {
    id: element.id,
    stroke: element.stroke,
    fill: element.fill,
    fillStyle: element.fillStyle,
    strokeWidth: element.strokeWidth,
    roughness: element.roughness,
    opacity: element.opacity,
    seed: element.seed,
    instrument: element.instrument,
    fillGap: element.fillGap,
  };
}

function average(points: Point[], score: (point: Point) => number) {
  let total = 0;
  for (const point of points) total += score(point);
  return total / points.length;
}

function ellipseDistance(point: Point, bounds: { x: number; y: number; width: number; height: number }) {
  const rx = bounds.width / 2;
  const ry = bounds.height / 2;
  const nx = (point.x - (bounds.x + rx)) / (rx || 1);
  const ny = (point.y - (bounds.y + ry)) / (ry || 1);
  return Math.abs(Math.hypot(nx, ny) - 1);
}

function rectDistance(point: Point, bounds: { x: number; y: number; width: number; height: number }) {
  const dx = Math.min(Math.abs(point.x - bounds.x), Math.abs(point.x - (bounds.x + bounds.width)));
  const dy = Math.min(Math.abs(point.y - bounds.y), Math.abs(point.y - (bounds.y + bounds.height)));
  return Math.min(dx, dy) / (Math.min(bounds.width, bounds.height) || 1);
}

function endHook(points: Point[]) {
  const late = points[Math.max(0, points.length - 4)];
  const end = points[points.length - 1];
  const start = points[0];
  const main = Math.atan2(late.y - start.y, late.x - start.x);
  const tip = Math.atan2(end.y - late.y, end.x - late.x);
  const turn = Math.atan2(Math.sin(tip - main), Math.cos(tip - main));
  return Math.abs(turn) > 0.7;
}
