"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { SketchEngine } from "@/lib/editor/engine";
import { elementsBounds } from "@/lib/editor/geometry";
import { defaultStyle } from "@/lib/editor/palette";
import { renderScene } from "@/lib/editor/render";
import { STICKER_GROUPS, registerImported, type Sticker, type StickerGroup } from "@/lib/editor/stickers";

type SetEntry = {
  id: string;
  label: string;
  author: string;
  source: string;
  count: number;
  names: string[];
  preview: Sticker[];
};

let indexCache: Promise<SetEntry[]> | null = null;
const setCache = new Map<string, Promise<Sticker[]>>();

function loadIndex() {
  indexCache ??= fetch("/stickers/index.json", { cache: "no-cache" })
    .then((response) => {
      if (!response.ok) throw new Error("index");
      return response.json() as Promise<SetEntry[]>;
    })
    .catch((error) => {
      indexCache = null;
      throw error;
    });
  return indexCache;
}

function loadSet(id: string) {
  let job = setCache.get(id);
  if (!job) {
    job = fetch(`/stickers/${encodeURIComponent(id)}.json`, { cache: "no-cache" })
      .then((response) => {
        if (!response.ok) throw new Error(id);
        return response.json() as Promise<Sticker[]>;
      })
      .then((stickers) => {
        registerImported([{ stickers }]);
        return stickers;
      })
      .catch((error) => {
        setCache.delete(id);
        throw error;
      });
    setCache.set(id, job);
  }
  return job;
}

export function StickerLibrary({
  engine,
  onClose,
}: {
  engine: SketchEngine;
  onClose: () => void;
}) {
  const [catalog, setCatalog] = useState<SetEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [libraryId, setLibraryId] = useState<string | null>(null);
  const [zhijianGroup, setZhijianGroup] = useState(STICKER_GROUPS[0].id);
  const [loaded, setLoaded] = useState<Record<string, Sticker[]>>({});

  useEffect(() => {
    let live = true;
    loadIndex()
      .then((data) => {
        if (live) setCatalog(data);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);

  const needle = query.trim().toLowerCase();
  const openLibrary = catalog?.find((library) => library.id === libraryId) ?? null;
  const openZhijian = libraryId === "zhijian";
  const zhijianCount = STICKER_GROUPS.reduce((sum, group) => sum + group.stickers.length, 0);

  const want = useMemo(() => {
    const ids = new Set<string>();
    if (openLibrary) ids.add(openLibrary.id);
    if (needle && catalog) {
      let hits = 0;
      for (const library of catalog) {
        const libraryHit =
          library.label.toLowerCase().includes(needle) || library.author.toLowerCase().includes(needle);
        if (libraryHit || library.names.some((name) => name.toLowerCase().includes(needle))) {
          ids.add(library.id);
          hits += 1;
        }
        if (hits >= 8) break;
      }
    }
    return [...ids];
  }, [openLibrary, needle, catalog]);

  useEffect(() => {
    let live = true;
    for (const id of want) {
      if (loaded[id]) continue;
      loadSet(id)
        .then((stickers) => {
          if (live) setLoaded((current) => (current[id] ? current : { ...current, [id]: stickers }));
        })
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
  }, [want, loaded]);

  const matches = useMemo(() => {
    if (!needle) return [];
    const found: { sticker: Sticker; library: string }[] = [];
    const take = (sticker: Sticker, library: string, libraryHit: boolean) => {
      if (found.length >= 96) return;
      if (libraryHit || sticker.name.toLowerCase().includes(needle)) found.push({ sticker, library });
    };
    const zhijianHit = "纸间".includes(needle);
    for (const group of STICKER_GROUPS) {
      const groupHit =
        group.label.toLowerCase().includes(needle) ||
        ((group.id === "tech" || group.id === "ai") && (needle === "ai" || "人工智能".includes(needle))) ||
        (group.id === "explain" && "科普讲解".includes(needle));
      for (const sticker of group.stickers) take(sticker, "纸间", zhijianHit || groupHit);
    }
    for (const library of catalog ?? []) {
      const stickers = loaded[library.id];
      if (!stickers) continue;
      const libraryHit =
        library.label.toLowerCase().includes(needle) || library.author.toLowerCase().includes(needle);
      for (const sticker of stickers) take(sticker, library.label, libraryHit);
    }
    return found;
  }, [needle, catalog, loaded]);

  const directory = useMemo(() => {
    const rows: { id: string; label: string; author: string; count: number; preview: Sticker[] }[] = [
      {
        id: "zhijian",
        label: "纸间",
        author: "纸上的小印章",
        count: zhijianCount,
        preview: STICKER_GROUPS.slice(0, 3).map((group) => group.stickers[0]).filter(Boolean),
      },
    ];
    for (const library of catalog ?? []) {
      rows.push({
        id: library.id,
        label: library.label,
        author: library.author,
        count: library.count,
        preview: library.preview,
      });
    }
    if (!needle) return rows;
    return rows.filter(
      (row) =>
        row.label.toLowerCase().includes(needle) ||
        row.author.toLowerCase().includes(needle),
    );
  }, [catalog, needle, zhijianCount]);

  const openStickers = openZhijian
    ? (STICKER_GROUPS.find((group) => group.id === zhijianGroup)?.stickers ?? [])
    : openLibrary
      ? (loaded[openLibrary.id] ?? null)
      : [];

  return (
    <aside
      className="pointer-events-auto absolute top-20 right-3 z-30 flex max-h-[min(36rem,calc(100dvh-11rem))] w-[min(26rem,calc(100vw-1.5rem))] flex-col md:top-24 md:bottom-28 md:max-h-none"
      aria-label="贴纸库"
    >
      <div className="dock flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
          <div>
            <div className="text-sm font-medium text-[#151515]">贴纸库</div>
            <p className="text-[11px] text-[#6b6b74]">
              {catalog ? `${directory.length} 套 · ` : ""}点一张贴到纸上，也可以拖过去
            </p>
          </div>
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            收起
          </Button>
        </div>
        <div className="px-3 pb-2">
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLibraryId(null);
            }}
            placeholder="搜机器人、图表、横幅，或一套图的名字"
            aria-label="搜索贴纸"
            className="w-full rounded-lg border border-[#e4d8c4] bg-[#f1f1f5] px-3 py-1.5 text-sm text-[#151515] outline-none placeholder:text-[#8b8b94] focus:border-[#151515]/50"
            autoFocus
          />
        </div>

        {libraryId && !needle ? (
          <LibraryItems
            title={openZhijian ? "纸间" : (openLibrary?.label ?? "图库")}
            author={openZhijian ? "纸上的小印章" : openLibrary?.author}
            groups={openZhijian ? STICKER_GROUPS : undefined}
            groupId={zhijianGroup}
            onGroup={setZhijianGroup}
            stickers={openStickers ?? []}
            loading={openStickers === null}
            onBack={() => setLibraryId(null)}
            onPlace={(id) => engine.placeSticker(id)}
          />
        ) : (
          <div className="ink-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            {needle && matches.length > 0 && (
              <div className="mb-3 grid grid-cols-4 gap-1.5">
                {matches.map(({ sticker }) => (
                  <StickerButton key={sticker.id} sticker={sticker} onPlace={() => engine.placeSticker(sticker.id)} />
                ))}
              </div>
            )}
            {directory.length > 0 && (
              <ul className="grid grid-cols-2 gap-1.5">
                {directory.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className="flex w-full flex-col gap-1.5 rounded-xl border border-transparent bg-[#f1f1f5]/60 p-2 text-left hover:border-[#151515]/35 hover:bg-[#f1f1f5]"
                      onClick={() => {
                        setLibraryId(row.id);
                        setQuery("");
                      }}
                    >
                      <span className="flex h-10 items-center gap-1" aria-hidden>
                        {row.preview.slice(0, 3).map((sticker) => (
                          <StickerPreview key={sticker.id} sticker={sticker} size={40} />
                        ))}
                      </span>
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm text-[#151515]">{row.label}</span>
                        <span className="shrink-0 text-[11px] text-[#8b8b94]">{row.count} 张</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!catalog && !failed && <p className="px-2 py-3 text-[11px] text-[#8b8b94]">公共图库还在打开</p>}
            {failed && <p className="px-2 py-3 text-[11px] text-[#8b8b94]">公共图库没打开，纸间这一套还可以用</p>}
            {needle && directory.length === 0 && matches.length === 0 && (
              <p className="px-2 py-3 text-sm text-[#6b6b74]">没有叫这个的图</p>
            )}
            <p className="px-2 pt-3 text-[11px] leading-5 text-[#8b8b94]">
              纸间以外的图来自 Excalidraw 公共图库，MIT 协议，可以商用。
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}

function LibraryItems({
  title,
  author,
  groups,
  groupId,
  onGroup,
  stickers,
  loading,
  onBack,
  onPlace,
}: {
  title: string;
  author?: string;
  groups?: StickerGroup[];
  groupId?: string;
  onGroup?: (id: string) => void;
  stickers: Sticker[];
  loading?: boolean;
  onBack: () => void;
  onPlace: (id: string) => void;
}) {
  return (
    <>
      <div className="flex items-center gap-2 px-3 pb-2">
        <Button type="button" size="sm" variant="ghost" onClick={onBack}>
          全部图库
        </Button>
        <div className="min-w-0">
          <div className="truncate text-sm text-[#151515]">{title}</div>
          {author ? <div className="truncate text-[11px] text-[#8b8b94]">{author}</div> : null}
        </div>
      </div>
      {groups && onGroup && (
        <div className="ink-scroll flex gap-1 overflow-x-auto px-3 pb-2">
          {groups.map((group) => (
            <Button
              key={group.id}
              type="button"
              size="sm"
              variant={group.id === groupId ? "default" : "ghost"}
              aria-pressed={group.id === groupId}
              className="shrink-0"
              onClick={() => onGroup(group.id)}
            >
              {group.label}
            </Button>
          ))}
        </div>
      )}
      <div className="ink-scroll grid min-h-0 flex-1 grid-cols-4 content-start gap-1.5 overflow-y-auto px-3 pb-3">
        {stickers.map((sticker) => (
          <StickerButton key={sticker.id} sticker={sticker} onPlace={() => onPlace(sticker.id)} />
        ))}
        {loading && <p className="col-span-4 px-1 py-3 text-[11px] text-[#8b8b94]">这一套还在打开</p>}
      </div>
    </>
  );
}

function StickerButton({ sticker, onPlace }: { sticker: Sticker; onPlace: () => void }) {
  return (
    <button
      type="button"
      draggable
      title={sticker.name}
      aria-label={sticker.name}
      className="flex items-center justify-center rounded-xl border border-transparent bg-[#f1f1f5] p-1 hover:border-[#151515]/40"
      onDragStart={(event) => {
        event.dataTransfer.setData("application/x-zhijian-sticker", sticker.id);
        event.dataTransfer.setData("text/plain", sticker.name);
        event.dataTransfer.effectAllowed = "copy";
      }}
      onClick={onPlace}
    >
      <StickerPreview sticker={sticker} />
    </button>
  );
}

function StickerPreview({ sticker, size = 64 }: { sticker: Sticker; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = 2;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const bounds = elementsBounds(sticker.elements);
    if (!bounds) return;
    const pad = Math.round(size / 10);
    const zoom = Math.min(
      (size - pad * 2) / Math.max(bounds.width, 1),
      (size - pad * 2) / Math.max(bounds.height, 1),
    );
    renderScene({
      canvas,
      dpr,
      width: size,
      height: size,
      elements: sticker.elements,
      preview: null,
      view: {
        zoom,
        x: (size - bounds.width * zoom) / 2 - bounds.x * zoom,
        y: (size - bounds.height * zoom) / 2 - bounds.y * zoom,
      },
      paper: "plain",
      sheet: "#f1f1f5",
      selection: new Set(),
      marquee: null,
      hideId: null,
      hoverId: null,
      pointer: null,
      tool: "select",
      style: defaultStyle,
      showUi: false,
    });
  }, [sticker, size]);

  return <canvas ref={ref} style={{ width: size, height: size }} aria-hidden />;
}
