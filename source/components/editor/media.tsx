"use client";

import { elementBounds } from "@/lib/editor/geometry";
import type { SceneElement, View } from "@/lib/editor/types";

export function MediaLayer({
  elements,
  erasing,
  view,
  playingId,
}: {
  elements: SceneElement[];
  erasing?: ReadonlyMap<string, number>;
  view: View;
  playingId: string | null;
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[2] overflow-hidden">
      {elements.map((element) => {
        if (element.type !== "image" && element.type !== "video") return null;
        const box = elementBounds(element);
        if (box.width < 2 || box.height < 2) return null;
        const playing = element.type === "video" && playingId === element.id;
        return (
          <div
            key={element.id}
            className="pointer-events-none absolute overflow-hidden bg-[#f7f1e6]/40"
            style={{
              opacity: element.opacity * (erasing?.has(element.id) ? 0.16 : 1),
              transition: "opacity 150ms",
              left: box.x * view.zoom + view.x,
              top: box.y * view.zoom + view.y,
              width: box.width * view.zoom,
              height: box.height * view.zoom,
            }}
          >
            {element.type === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={element.src} alt={element.name} draggable={false} className="pointer-events-none h-full w-full object-contain" />
            ) : element.provider === "file" || element.provider === "direct" ? (
              <video
                src={element.src}
                className={playing ? "pointer-events-auto h-full w-full" : "pointer-events-none h-full w-full"}
                controls={playing}
                playsInline
              />
            ) : (
              <iframe
                title={element.name}
                src={element.src}
                className={playing ? "pointer-events-auto h-full w-full border-0" : "pointer-events-none h-full w-full border-0"}
                sandbox="allow-scripts allow-same-origin allow-presentation"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                referrerPolicy="strict-origin-when-cross-origin"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
