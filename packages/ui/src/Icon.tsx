import type { ReactNode } from "react";
import { Circle, Path, Rect, Svg } from "react-native-svg";
import { color as colors } from "./tokens.ts";

/** Drawn on a 24 by 24 grid, in the design's line style. */
const shapes = {
  back: <Path d="M15 5l-7 7 7 7" />,
  forward: <Path d="M9 5l7 7-7 7" />,
  down: <Path d="M6 9l6 6 6-6" />,
  close: <Path d="M6 6l12 12M18 6L6 18" />,
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  search: [<Circle key="lens" cx={11} cy={11} r={7} />, <Path key="handle" d="M20 20l-4-4" />],
  /** The search lens with a barcode in it: "Add or check". */
  addOrCheck: [<Circle key="lens" cx={10.5} cy={10.5} r={7.5} />, <Path key="bars" d="M21 21l-5-5M7.5 8v5M10.5 7v7M13.5 8v5" />],
  barcode: <Path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 9v6M11 9v6M13.5 9v6M16 9v6" />,
  light: [<Path key="lamp" d="M8 3h8l-1.5 7v11h-5V10z" />, <Path key="switch" d="M12 13v2" />],
  settings: [<Path key="lines" d="M4 7h10M18 7h2M4 17h2M10 17h10" />, <Circle key="a" cx={16} cy={7} r={2.2} />, <Circle key="b" cx={8} cy={17} r={2.2} />],
  wall: [
    <Rect key="large" x={3.5} y={3.5} width={10} height={10} rx={1} />,
    <Path key="small" d="M17 3.5h3.5V8H17zM17 11.5h3.5V16H17zM3.5 17H8v3.5H3.5zM11.5 17H16v3.5h-4.5z" />,
  ],
  /** A record in a crate. */
  crate: <Path d="M5 11a7 7 0 0 1 14 0M3 11h5l4 5 4-5h5v9H3z" />,
  artist: [<Circle key="head" cx={12} cy={8} r={4} />, <Path key="shoulders" d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" />],
  bookmark: <Path d="M6 3.5h12V21l-6-4.5L6 21z" />,
  /** A chosen one among others. */
  select: [<Rect key="other" x={3.5} y={3.5} width={13} height={13} rx={2} />, <Path key="chosen" d="M20.5 8v12.5H8M7 10l2.3 2.3L13.3 8" />],
  trash: <Path d="M4 6.5h16M9 6.5V4h6v2.5M6 6.5l1 14h10l1-14M10 10.5v6M14 10.5v6" />,
  list: <Path d="M9 6h12M9 12h12M9 18h12M3.5 6h1.5M3.5 12h1.5M3.5 18h1.5" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof shapes;

export interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

/** Decoration only: whatever it is on needs its own label. */
export function Icon({ name, size = 22, color = colors.text, strokeWidth = 1.8 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {shapes[name]}
    </Svg>
  );
}
