import type { VideoProvider } from "./types";

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const BVID = /^BV[0-9A-Za-z]{10}$/;

export function parseVideoUrl(input: string): { src: string; provider: Exclude<VideoProvider, "file">; name: string } | null {
  const text = input.trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.replace(/^www\./, "");
  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    return youtube(id);
  }
  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
    if (url.pathname === "/watch") return youtube(url.searchParams.get("v") ?? "");
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live") return youtube(parts[1] ?? "");
  }
  if (host === "bilibili.com" || host === "m.bilibili.com") {
    const match = url.pathname.match(/\/video\/(BV[0-9A-Za-z]{10})/);
    if (match) return bilibili(match[1]);
  }
  if (host === "player.bilibili.com") {
    return bilibili(url.searchParams.get("bvid") ?? "");
  }
  if (/\.(mp4|webm|ogg|mov|m4v)$/i.test(url.pathname)) {
    return { src: url.toString(), provider: "direct", name: decodeName(url.pathname) };
  }
  return null;
}

function youtube(id: string) {
  if (!YOUTUBE_ID.test(id)) return null;
  return {
    src: `https://www.youtube-nocookie.com/embed/${id}?rel=0`,
    provider: "youtube" as const,
    name: "YouTube",
  };
}

function bilibili(id: string) {
  if (!BVID.test(id)) return null;
  return {
    src: `https://player.bilibili.com/player.html?bvid=${id}&autoplay=0&danmaku=0`,
    provider: "bilibili" as const,
    name: "哔哩哔哩",
  };
}

function decodeName(pathname: string) {
  const base = pathname.split("/").filter(Boolean).pop() ?? "视频";
  try {
    return decodeURIComponent(base).slice(0, 40);
  } catch {
    return base.slice(0, 40);
  }
}

export function isImageSrc(src: string) {
  if (src.startsWith("blob:")) return src.length < 200;
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(src) && src.length < 1_800_000;
}

export function isVideoSrc(src: string, provider: VideoProvider) {
  if (provider === "file") return src.startsWith("blob:") && src.length < 200;
  if (provider === "direct") return parseVideoUrl(src)?.provider === "direct";
  if (provider === "youtube") return src.startsWith("https://www.youtube-nocookie.com/embed/");
  if (provider === "bilibili") return src.startsWith("https://player.bilibili.com/player.html?bvid=");
  return false;
}

export function packImage(file: File): Promise<{ src: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const maxEdge = 1600;
      const scale = Math.min(1, maxEdge / Math.max(image.width, image.height, 1));
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error("canvas"));
        return;
      }
      ctx.drawImage(image, 0, 0, width, height);
      const src = canvas.toDataURL("image/jpeg", 0.84);
      URL.revokeObjectURL(url);
      resolve({ src, width, height });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    image.src = url;
  });
}
