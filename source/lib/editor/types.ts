export type Tool =
  | "select"
  | "hand"
  | "rect"
  | "ellipse"
  | "diamond"
  | "arrow"
  | "line"
  | "draw"
  | "text"
  | "eraser"
  | "frame"
  | "lasso"
  | "laser"
  | "bucket";

export type VideoProvider = "file" | "youtube" | "bilibili" | "direct";

export type Instrument = "pencil" | "pen" | "brush" | "crayon" | "charcoal" | "marker";

export type TextFont =
  | "hand"
  | "round"
  | "flow"
  | "casual"
  | "quiet"
  | "marker"
  | "kai"
  | "song"
  | "kuaile"
  | "xiaowei"
  | "huangyou"
  | "brush"
  | "cursive"
  | "longcang"
  | "smiley"
  | "manhei"
  | "yozai"
  | "yuan975"
  | "chillround"
  | "zhuokai"
  | "maocao"
  | "hei";

export type FillStyle = "none" | "hachure" | "solid" | "cross-hatch" | "dots";

export type Paper = "plain" | "dots" | "grid" | "manuscript" | "night";

export type FrameId =
  | "free"
  | "cinema"
  | "wide"
  | "laptop"
  | "photo"
  | "standard"
  | "square"
  | "feed"
  | "poster"
  | "sheet"
  | "story";

export type PageFrame = Exclude<FrameId, "free">;

export type PageEffect = "glide" | "fade" | "morph";

export type SheetPage = {
  id: string;
  frame: PageFrame;
  note: string;
  effect: PageEffect;
};

export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export type Point = {
  x: number;
  y: number;
  pressure?: number;
};

export type Box = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type View = {
  x: number;
  y: number;
  zoom: number;
};

export type StrokeStyle = "solid" | "dashed" | "dotted";
export type TextAlign = "left" | "center" | "right";

export type DrawStyle = {
  strokeStyle?: StrokeStyle;
  cornerRadius?: number;
  fontSize?: number;
  textAlign?: TextAlign;
  stroke: string;
  fill: string;
  fillStyle: FillStyle;
  strokeWidth: number;
  roughness: number;
  opacity: number;
  instrument: Instrument;
  textFont: TextFont;
  fillGap: number;
  letterSpacing?: number;
  lineHeight?: number;
};

type Common = {
  strokeStyle?: StrokeStyle;
  cornerRadius?: number;
  link?: string;
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  stroke: string;
  fill: string;
  fillStyle: FillStyle;
  strokeWidth: number;
  roughness: number;
  opacity: number;
  seed: number;
  instrument: Instrument;
  fillGap?: number;
};

export type SceneElement = Common &
  (
    | { type: "rect" | "ellipse" | "diamond" }
    | { type: "line" | "arrow" | "draw"; points: Point[]; continuous?: true }
    | { type: "web"; url: string }
    | {
        type: "text";
        text: string;
        textAlign?: TextAlign;
        fontSize: number;
        font: TextFont;
        /** extra space between characters, in em */
        letterSpacing?: number;
        /** line height as a multiple of the font size */
        lineHeight?: number;
      }
    | { type: "image"; src: string; name: string }
    | { type: "video"; src: string; name: string; provider: VideoProvider }
  );

export type SketchMeta = {
  id: string;
  name: string;
  updatedAt: number;
  count: number;
};

export type StoredSketch = {
  id: string;
  name: string;
  paper: Paper;
  sheet: string;
  frame: FrameId;
  pages: SheetPage[];
  columns: number;
  activePageId: string | null;
  note: string;
  paletteId: string | null;
  updatedAt: number;
  elements: SceneElement[];
  view: View;
};

export type AlbumFile = {
  version: 1;
  activeId: string;
  sketches: StoredSketch[];
};
