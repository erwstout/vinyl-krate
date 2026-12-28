import { decode } from "jpeg-js";

/** Hues are counted in this many groups. */
const GROUPS = 24;
/** Dark enough for off-white text to stay readable on it: about 9:1 at worst. */
const LIGHTNESS = 0.14;
const MAX_SATURATION = 0.6;
/** Reads about this many pixels, which is plenty for one color. */
const SAMPLES = 10_000;

/** The cover's main color, made dark, as "#rrggbb". Null when the picture can't be read. */
export function coverColor(jpeg: Uint8Array): string | null {
  let image: { width: number; height: number; data: Uint8Array };
  try {
    image = decode(jpeg, { useTArray: true, maxMemoryUsageInMB: 64, maxResolutionInMP: 4 });
  } catch {
    return null;
  }
  const groups = Array.from({ length: GROUPS }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
  const step = Math.max(1, Math.floor((image.width * image.height) / SAMPLES));
  for (let i = 0; i < image.data.length; i += 4 * step) {
    const [r, g, b] = [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!];
    const { hue, saturation, lightness } = toHsl(r, g, b);
    // Colorful pixels count most. The small extra lets a gray cover still win with its own gray.
    const weight = saturation * (1 - Math.abs(2 * lightness - 1)) + 0.001;
    const group = groups[Math.floor(hue * GROUPS) % GROUPS]!;
    group.weight += weight;
    group.r += r * weight;
    group.g += g * weight;
    group.b += b * weight;
  }
  const main = groups.reduce((best, group) => (group.weight > best.weight ? group : best));
  if (main.weight === 0) return null;
  const { hue, saturation } = toHsl(main.r / main.weight, main.g / main.weight, main.b / main.weight);
  return toHex(hue, Math.min(saturation, MAX_SATURATION), LIGHTNESS);
}

/** From 0-255 channels to 0-1 hue, saturation and lightness. */
function toHsl(red: number, green: number, blue: number) {
  const [r, g, b] = [red / 255, green / 255, blue / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const range = max - min;
  const lightness = (max + min) / 2;
  if (range === 0) return { hue: 0, saturation: 0, lightness };
  const saturation = range / (1 - Math.abs(2 * lightness - 1));
  const sixth = max === r ? (g - b) / range : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return { hue: ((sixth + 6) % 6) / 6, saturation, lightness };
}

function toHex(hue: number, saturation: number, lightness: number): string {
  const channel = (n: number) => {
    const k = (n + hue * 12) % 12;
    const value = lightness - saturation * Math.min(lightness, 1 - lightness) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}
