import { decode } from "jpeg-js";

/** Pixel measurements work even when no connected model accepts images. */
export function frameSummary(bytes: Buffer) {
  try {
    const { width, height, data } = decode(bytes, {
      maxResolutionInMP: 6,
      maxMemoryUsageInMB: 128,
    });
    const colors = new Map<number, number>();
    const stride = Math.max(1, Math.floor(Math.sqrt((width * height) / 24000)));
    let total = 0,
      brightness = 0,
      dominant = 0;
    for (let y = 0; y < height; y += stride)
      for (let x = 0; x < width; x += stride) {
        const i = 4 * (y * width + x);
        const code =
          (data[i] >> 4) * 256 + (data[i + 1] >> 4) * 16 + (data[i + 2] >> 4);
        const count = (colors.get(code) ?? 0) + 1;
        colors.set(code, count);
        if (count > (colors.get(dominant) ?? 0)) dominant = code;
        brightness +=
          data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
        total++;
      }
    const coverage = (colors.get(dominant) ?? 0) / total;
    return [
      width + "×" + height + " pixels",
      "mean brightness " + Math.round(brightness / total / 2.55) + "%",
      "dominant color ≈ #" +
        dominant.toString(16).padStart(3, "0") +
        " (" +
        Math.round(coverage * 100) +
        "%)",
      coverage > 0.985
        ? "Nearly uniform frame. Check for blank or missing content."
        : "",
    ]
      .filter(Boolean)
      .join(", ");
  } catch {
    return "Pixel statistics unavailable for this capture.";
  }
}
