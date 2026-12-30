// Registers the sliced fonts from public/fonts/manifest.json as FontFace
// objects. Nothing is downloaded until a slice's characters are drawn.

type Manifest = {
  rankSpans: [number, number][];
  fonts: Record<string, { family: string; basic: string; ranked: boolean[]; tail: string[] }>;
};

let started: Promise<void> | null = null;

function ranges(codes: number[]) {
  const sorted = [...new Set(codes)].sort((a, b) => a - b);
  const out: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  const push = () => out.push(start === prev ? `U+${start.toString(16)}` : `U+${start.toString(16)}-${prev.toString(16)}`);
  for (const code of sorted.slice(1)) {
    if (code === prev + 1) {
      prev = code;
      continue;
    }
    push();
    start = prev = code;
  }
  push();
  return out.join(",");
}

export function registerFonts() {
  if (started || typeof document === "undefined" || typeof FontFace === "undefined") return started;
  started = (async () => {
    const [manifest, rankText] = await Promise.all([
      fetch("/fonts/manifest.json").then((response) => response.json() as Promise<Manifest>),
      fetch("/fonts/rank.txt").then((response) => response.text()),
    ]);
    const rank = Array.from(rankText, (ch) => ch.codePointAt(0) ?? 0);
    const spanRanges = manifest.rankSpans.map(([start, end]) => ranges(rank.slice(start, end)));
    const descriptors = { weight: "400", style: "normal", display: "swap" } as const;
    for (const [id, font] of Object.entries(manifest.fonts)) {
      const add = (file: string, unicodeRange: string) => {
        if (!unicodeRange) return;
        const face = new FontFace(font.family, `url(/fonts/${id}/${file}.woff2) format("woff2")`, {
          ...descriptors,
          unicodeRange,
        });
        document.fonts.add(face);
      };
      // later faces win where ranges overlap: rare spans go in first
      font.tail.forEach((range, index) => add(`t${index}`, range));
      add("b", font.basic);
      font.ranked.forEach((present, index) => {
        if (present) add(`r${index}`, spanRanges[index]);
      });
    }
  })().catch(() => undefined);
  return started;
}

export function fontsRegistered() {
  return registerFonts() ?? Promise.resolve();
}
