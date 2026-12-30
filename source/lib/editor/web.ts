/** Use the same policy for pasted URLs, restored cards, previews and clicks. */
export function safeWebUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  const authority = /^https:\/\/([^/?#]+)/i.exec(value)?.[1];
  if (!authority || authority.includes("@") || value.includes("\\") || /\p{Cc}/u.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

let openExternal: ((url: string) => unknown) | undefined;

export function setOpenLink(callback: (url: string) => unknown) {
  openExternal = callback;
}

/** Called only from an explicit user gesture. Let Orca handle external links in its sandbox. */
export async function openLink(raw: string): Promise<boolean> {
  const url = safeWebUrl(raw);
  if (!url) return false;
  try {
    if (openExternal) {
      const result = await openExternal(url);
      if (result && typeof result === "object" && "opened" in result) return result.opened === true;
      return result !== false;
    }
    window.open(url, "_blank", "noopener,noreferrer");
    return true;
  } catch {
    return false;
  }
}
