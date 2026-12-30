import { elementBounds, inBox } from "./geometry";
import type { Box, SceneElement } from "./types";

export type MorphPair = {
  from: SceneElement;
  to: SceneElement;
};

export type MorphPlan = {
  fromPage: Box;
  toPage: Box;
  pairs: MorphPair[];
  leaving: SceneElement[];
  arriving: SceneElement[];
};

function centerOf(element: SceneElement, page: Box) {
  const bounds = elementBounds(element);
  return {
    x: (bounds.x + bounds.width / 2 - page.x) / page.width,
    y: (bounds.y + bounds.height / 2 - page.y) / page.height,
  };
}

function contentKey(element: SceneElement) {
  if (element.type === "text") {
    const text = element.text.trim().replace(/\s+/g, " ");
    return text ? `text:${text}` : "";
  }
  if (element.type === "image" || element.type === "video") return `${element.type}:${element.src}`;
  return "";
}

function onPage(element: SceneElement, page: Box) {
  const bounds = elementBounds(element);
  return inBox({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }, page);
}

export function pairPages(elements: SceneElement[], fromPage: Box, toPage: Box): MorphPlan {
  const sources = elements.filter((element) => onPage(element, fromPage));
  const targets = elements.filter((element) => onPage(element, toPage));
  const usedFrom = new Set<string>();
  const usedTo = new Set<string>();
  const pairs: MorphPair[] = [];

  const take = (from: SceneElement, to: SceneElement) => {
    pairs.push({ from, to });
    usedFrom.add(from.id);
    usedTo.add(to.id);
  };

  const buckets = new Map<string, { from: SceneElement[]; to: SceneElement[] }>();
  for (const element of sources) {
    const key = contentKey(element);
    if (!key) continue;
    const bucket = buckets.get(key) ?? { from: [], to: [] };
    bucket.from.push(element);
    buckets.set(key, bucket);
  }
  for (const element of targets) {
    const key = contentKey(element);
    if (!key || !buckets.has(key)) continue;
    buckets.get(key)?.to.push(element);
  }
  for (const bucket of buckets.values()) {
    const open = [...bucket.to];
    for (const source of bucket.from) {
      if (!open.length) break;
      const origin = centerOf(source, fromPage);
      let best = 0;
      let bestDist = Infinity;
      open.forEach((candidate, index) => {
        const next = centerOf(candidate, toPage);
        const dist = Math.hypot(origin.x - next.x, origin.y - next.y);
        if (dist < bestDist) {
          best = index;
          bestDist = dist;
        }
      });
      const chosen = open.splice(best, 1)[0];
      if (chosen) take(source, chosen);
    }
  }

  const restFrom = sources.filter((element) => !usedFrom.has(element.id));
  const restTo = targets.filter((element) => !usedTo.has(element.id));
  const ranked: { from: SceneElement; to: SceneElement; dist: number }[] = [];
  for (const source of restFrom) {
    const origin = centerOf(source, fromPage);
    for (const target of restTo) {
      if (source.type !== target.type) continue;
      const next = centerOf(target, toPage);
      const color = source.stroke === target.stroke ? 0 : 0.18;
      ranked.push({
        from: source,
        to: target,
        dist: Math.hypot(origin.x - next.x, origin.y - next.y) + color,
      });
    }
  }
  ranked.sort((left, right) => left.dist - right.dist);
  for (const item of ranked) {
    if (usedFrom.has(item.from.id) || usedTo.has(item.to.id)) continue;
    if (item.dist > 1.2) continue;
    take(item.from, item.to);
  }

  return {
    fromPage,
    toPage,
    pairs,
    leaving: sources.filter((element) => !usedFrom.has(element.id)),
    arriving: targets.filter((element) => !usedTo.has(element.id)),
  };
}
