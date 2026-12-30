import index from "./font-packs.json" with { type: "json" };

// Release assets contain only the licensed typeface and its notices. Never
// accept a URL or font family from a document, file name, or downloaded header.
const packs: Record<string, { size: number; sha256: string }> = index;
export const packInfo = (id: string) => Object.hasOwn(packs, id) ? packs[id] : undefined;
export const packURL = (id: string) => packInfo(id)
  ? "https://github.com/zizic04/orca-zhijian/releases/download/v1.3.0/" + id + ".zjfont"
  : "";

export async function unpackFont(id: string, data: ArrayBuffer) {
  const info = packInfo(id);
  if (!info || data.byteLength !== info.size) throw Error("字体包大小不匹配，请选择 " + id + ".zjfont");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  const hex = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== info.sha256) throw Error("字体包校验失败，请重新下载。");
  const bytes = new Uint8Array(data);
  const end = bytes.indexOf(10, 5);
  const decode = new TextDecoder();
  if (end < 6 || decode.decode(bytes.subarray(0, 5)) !== "ZJF1\n") throw Error("无效的字体包");
  const header = JSON.parse(decode.decode(bytes.subarray(5, end)));
  if (header.id !== id) throw Error("字体包不匹配");
  let offset = end + 1;
  const pieces = new Map<string, ArrayBuffer>();
  for (const [name, length] of Object.entries<number>(header.pieces)) {
    if (!Number.isSafeInteger(length) || length < 48 || offset + length > bytes.length) throw Error("字体包不完整");
    pieces.set(name, data.slice(offset, offset + length));
    offset += length;
  }
  if (offset !== bytes.length) throw Error("字体包长度有误");
  return pieces;
}

// IndexedDB belongs to the isolated editor origin. No storage:own quota,
// project-file changes, service workers, or external requests.
function access<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("zhijian-fonts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("packs");
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error("字体存储忙，请重新打开画布。"));
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction("packs", mode);
        const action = operation(tx.objectStore("packs"));
        tx.oncomplete = () => resolve(action.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export const cachedIds = () => access("readonly", store => store.getAllKeys());
export const readPack = (id: string) => access<ArrayBuffer>("readonly", store => store.get(id));
export const savePack = (id: string, data: ArrayBuffer) => access("readwrite", store => store.put(data, id));
