import type { CSSProperties } from "react";

// Optical centres in the original 1254px transparent artwork. A single mask
// keeps both light and dark variants aligned, including hover and contrast modes.
function symbol(x: number, y: number) {
  const cell = 164;
  const scale = (1254 / cell) * 100 + "%";
  const position = (centre: number) =>
    ((centre - cell / 2) / (1254 - cell)) * 100 + "%";
  const mask =
    "url(/media/brand/ergo-symbols.png) " +
    position(x) +
    " " +
    position(y) +
    " / " +
    scale +
    " " +
    scale +
    " no-repeat";
  return function MenuSymbol({
    size = 18,
    className,
    style,
  }: {
    size?: number;
    className?: string;
    style?: CSSProperties;
  }) {
    return (
      <i
        aria-hidden="true"
        className={className}
        style={{
          display: "inline-block",
          width: size,
          height: size,
          flex: "none",
          verticalAlign: "middle",
          backgroundColor: "currentColor",
          mask,
          WebkitMask: mask,
          ...style,
        }}
      />
    );
  };
}

export const SquarePen = symbol(125, 133),
  Search = symbol(322, 132),
  Library = symbol(523, 132),
  Plug = symbol(731, 133),
  CheckCircle = symbol(935, 134),
  FolderPlus = symbol(1136, 133),
  UserRound = symbol(116, 345),
  Settings = symbol(318, 345),
  Sun = symbol(523, 344),
  Bell = symbol(731, 343),
  Mic = symbol(935, 343),
  SlidersHorizontal = symbol(1137, 344),
  Bookmark = symbol(116, 556),
  History = symbol(318, 559),
  Database = symbol(521, 557),
  Boxes = symbol(730, 557),
  Monitor = symbol(934, 559),
  ShieldCheck = symbol(1138, 556),
  Calendar = symbol(113, 764),
  BookOpen = symbol(318, 770),
  Link2 = symbol(523, 771),
  Landscape = symbol(730, 769),
  CircleHelp = symbol(934, 769),
  Globe = symbol(1137, 770),
  Terminal = symbol(116, 968),
  FileText = symbol(319, 967),
  Code = symbol(523, 968),
  GitBranch = symbol(731, 966),
  Retry = symbol(934, 971),
  Speaker = symbol(1138, 971),
  Archive = symbol(115, 1157),
  Trash2 = symbol(319, 1155),
  Pin = symbol(521, 1154),
  Pencil = symbol(727, 1155),
  Paperclip = symbol(934, 1157),
  Sparkles = symbol(1139, 1152);
