type SaveFile = (data: Blob, filename: string) => void;
let saveFile: SaveFile | undefined;

export function setSaveFile(handler: SaveFile) {
  saveFile = handler;
}

export function download(blob: Blob, filename: string) {
  if (saveFile) return saveFile(blob, filename);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
