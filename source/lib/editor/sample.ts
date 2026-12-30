import type { Point, SceneElement } from "./types";

function wave(x0: number, y: number, x1: number): Point[] {
  const points: Point[] = [];
  const steps = 28;
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    points.push({
      x: x0 + (x1 - x0) * t,
      y: y + Math.sin(t * Math.PI * 2.2) * 7,
    });
  }
  return points;
}

export function sampleElements(): SceneElement[] {
  const title: SceneElement = {
    id: "sample-title",
    type: "text",
    x: -250,
    y: -188,
    width: 320,
    height: 90,
    text: "把想法摊开",
    fontSize: 68,
    font: "hand",
    stroke: "#2a2622",
    fill: "transparent",
    fillStyle: "none",
    strokeWidth: 2,
    roughness: 1,
    opacity: 1,
    seed: 11,
    instrument: "brush",
  };
  const subtitle: SceneElement = {
    id: "sample-sub",
    type: "text",
    x: -242,
    y: -92,
    width: 360,
    height: 40,
    text: "手抖是留下的，不是失误。",
    fontSize: 28,
    font: "hand",
    stroke: "#6d645c",
    fill: "transparent",
    fillStyle: "none",
    strokeWidth: 1.6,
    roughness: 1.4,
    opacity: 1,
    seed: 12,
    instrument: "pencil",
  };
  const problem: SceneElement = {
    id: "sample-rect",
    type: "rect",
    x: -250,
    y: -8,
    width: 210,
    height: 138,
    stroke: "#2c4a6e",
    fill: "#2c4a6e",
    fillStyle: "hachure",
    strokeWidth: 1.8,
    roughness: 1.7,
    opacity: 1,
    seed: 21,
    instrument: "pencil",
  };
  const problemLabel: SceneElement = {
    id: "sample-problem",
    type: "text",
    x: -176,
    y: 36,
    width: 80,
    height: 48,
    text: "问题",
    fontSize: 36,
    font: "hand",
    stroke: "#2c4a6e",
    fill: "transparent",
    fillStyle: "none",
    strokeWidth: 2,
    roughness: 0.4,
    opacity: 1,
    seed: 22,
    instrument: "pen",
  };
  const thought: SceneElement = {
    id: "sample-ellipse",
    type: "ellipse",
    x: 48,
    y: -16,
    width: 168,
    height: 154,
    stroke: "#6667ab",
    fill: "transparent",
    fillStyle: "none",
    strokeWidth: 2.2,
    roughness: 0.4,
    opacity: 1,
    seed: 31,
    instrument: "pen",
  };
  const thoughtLabel: SceneElement = {
    id: "sample-thought",
    type: "text",
    x: 92,
    y: 34,
    width: 80,
    height: 48,
    text: "念头",
    fontSize: 36,
    font: "hand",
    stroke: "#6667ab",
    fill: "transparent",
    fillStyle: "none",
    strokeWidth: 2,
    roughness: 0.4,
    opacity: 1,
    seed: 32,
    instrument: "pen",
  };
  const link: SceneElement = {
    id: "sample-arrow",
    type: "arrow",
    x: -40,
    y: 58,
    width: 88,
    height: 8,
    stroke: "#2a2622",
    fill: "transparent",
    fillStyle: "none",
    strokeWidth: 2,
    roughness: 0.45,
    opacity: 1,
    seed: 41,
    instrument: "pen",
    points: [
      { x: -30, y: 62 },
      { x: 40, y: 58 },
    ],
  };
  const underline: SceneElement = {
    id: "sample-brush",
    type: "draw",
    x: -230,
    y: -48,
    width: 280,
    height: 20,
    stroke: "#c48a2a",
    fill: "transparent",
    fillStyle: "none",
    strokeWidth: 4.2,
    roughness: 2.4,
    opacity: 0.9,
    seed: 51,
    instrument: "brush",
    points: wave(-236, -46, 70),
  };
  return [title, subtitle, underline, problem, problemLabel, thought, thoughtLabel, link];
}
