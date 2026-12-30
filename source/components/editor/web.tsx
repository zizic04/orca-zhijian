"use client";

import { ArrowUpRight, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { SketchEngine } from "@/lib/editor/engine";
import { elementBounds } from "@/lib/editor/geometry";
import { openLink, safeWebUrl } from "@/lib/editor/web";

// The card is painted by the canvas. Only these explicit actions receive clicks,
// so the card itself can be dragged, resized and exported like any other shape.
export function WebLayer({ engine }: { engine: SketchEngine }) {
  if (engine.selection.size !== 1 || engine.tool !== "select" || engine.space || !engine.gestureIdle()) return null;
  const item = engine.elements.find((element) => engine.selection.has(element.id));
  if (item?.type !== "web") return null;
  const url = safeWebUrl(item.url);
  if (!url) return null;

  const box = elementBounds(item);
  const { view, width, height } = engine;
  const x = box.x * view.zoom + view.x;
  const y = box.y * view.zoom + view.y;
  const right = x + box.width * view.zoom;
  const bottom = y + box.height * view.zoom;
  if (x > width || right < 0 || y > height || bottom < 0) return null;
  const margin = Math.min(width / 2, engine.project ? 72 : 123);
  const left = Math.max(margin, Math.min(width - margin, (x + right) / 2));
  const top = bottom + 66 < height - 68 ? bottom + 16 : Math.max(8, Math.min(y - 56, height - 52));
  const open = async () => {
    if (!(await openLink(url))) engine.showToast("网页未打开");
  };

  return (
    <div
      key={item.id + url}
      className="dock absolute z-10 flex items-center gap-1 p-1"
      style={{ left, top, transform: "translateX(-50%)" }}
    >
      {!engine.project && (
        <Dialog>
          <DialogTrigger asChild>
            <Button type="button" variant="ghost" size="sm"><Eye />预览网页</Button>
          </DialogTrigger>
          <DialogContent
            showCloseButton={false}
            style={{ maxWidth: "min(1100px, 94vw)", height: "88dvh", gridTemplateRows: "auto minmax(0, 1fr)" }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1" style={{ flexBasis: 220 }}>
                <DialogTitle className="truncate" title={url}>{new URL(url).host}</DialogTitle>
                <DialogDescription>若网站禁止预览，可以在浏览器中打开。</DialogDescription>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={open}><ArrowUpRight />打开网页</Button>
              <DialogClose asChild>
                <Button type="button" size="sm">返回画布</Button>
              </DialogClose>
            </div>
            <iframe
              title="网页预览"
              src={url}
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              className="h-full w-full rounded-lg border bg-white"
            />
          </DialogContent>
        </Dialog>
      )}
      <Button type="button" variant="ghost" size="sm" onClick={open} title={url}><ArrowUpRight />打开网页</Button>
    </div>
  );
}
