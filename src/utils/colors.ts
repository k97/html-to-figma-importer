/**
 * HTML to Figma Importer - Color Parsing Utility
 *
 * Comprehensive color parsing that handles all CSS color formats:
 * - Hex colors (#fff, #ffffff, #ffffffff)
 * - RGB/RGBA (rgb(255, 255, 255), rgba(255, 255, 255, 0.5))
 * - HSL/HSLA (hsl(0, 100%, 50%), hsla(0, 100%, 50%, 0.5))
 * - Named colors (red, blue, transparent, etc.)
 *
 * @module utils/colors
 */

import type { RGBAColor } from '../types';

/**
 * Named CSS colors mapped to their hex values.
 * Includes all standard CSS named colors.
 */
const NAMED_COLORS: Record<string, string> = {
  // Basic colors
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
  cyan: '#00ffff',
  magenta: '#ff00ff',

  // Extended colors
  aliceblue: '#f0f8ff',
  antiquewhite: '#faebd7',
  aqua: '#00ffff',
  aquamarine: '#7fffd4',
  azure: '#f0ffff',
  beige: '#f5f5dc',
  bisque: '#ffe4c4',
  blanchedalmond: '#ffebcd',
  blueviolet: '#8a2be2',
  brown: '#a52a2a',
  burlywood: '#deb887',
  cadetblue: '#5f9ea0',
  chartreuse: '#7fff00',
  chocolate: '#d2691e',
  coral: '#ff7f50',
  cornflowerblue: '#6495ed',
  cornsilk: '#fff8dc',
  crimson: '#dc143c',
  darkblue: '#00008b',
  darkcyan: '#008b8b',
  darkgoldenrod: '#b8860b',
  darkgray: '#a9a9a9',
  darkgrey: '#a9a9a9',
  darkgreen: '#006400',
  darkkhaki: '#bdb76b',
  darkmagenta: '#8b008b',
  darkolivegreen: '#556b2f',
  darkorange: '#ff8c00',
  darkorchid: '#9932cc',
  darkred: '#8b0000',
  darksalmon: '#e9967a',
  darkseagreen: '#8fbc8f',
  darkslateblue: '#483d8b',
  darkslategray: '#2f4f4f',
  darkslategrey: '#2f4f4f',
  darkturquoise: '#00ced1',
  darkviolet: '#9400d3',
  deeppink: '#ff1493',
  deepskyblue: '#00bfff',
  dimgray: '#696969',
  dimgrey: '#696969',
  dodgerblue: '#1e90ff',
  firebrick: '#b22222',
  floralwhite: '#fffaf0',
  forestgreen: '#228b22',
  fuchsia: '#ff00ff',
  gainsboro: '#dcdcdc',
  ghostwhite: '#f8f8ff',
  gold: '#ffd700',
  goldenrod: '#daa520',
  gray: '#808080',
  grey: '#808080',
  greenyellow: '#adff2f',
  honeydew: '#f0fff0',
  hotpink: '#ff69b4',
  indianred: '#cd5c5c',
  indigo: '#4b0082',
  ivory: '#fffff0',
  khaki: '#f0e68c',
  lavender: '#e6e6fa',
  lavenderblush: '#fff0f5',
  lawngreen: '#7cfc00',
  lemonchiffon: '#fffacd',
  lightblue: '#add8e6',
  lightcoral: '#f08080',
  lightcyan: '#e0ffff',
  lightgoldenrodyellow: '#fafad2',
  lightgray: '#d3d3d3',
  lightgrey: '#d3d3d3',
  lightgreen: '#90ee90',
  lightpink: '#ffb6c1',
  lightsalmon: '#ffa07a',
  lightseagreen: '#20b2aa',
  lightskyblue: '#87cefa',
  lightslategray: '#778899',
  lightslategrey: '#778899',
  lightsteelblue: '#b0c4de',
  lightyellow: '#ffffe0',
  lime: '#00ff00',
  limegreen: '#32cd32',
  linen: '#faf0e6',
  maroon: '#800000',
  mediumaquamarine: '#66cdaa',
  mediumblue: '#0000cd',
  mediumorchid: '#ba55d3',
  mediumpurple: '#9370db',
  mediumseagreen: '#3cb371',
  mediumslateblue: '#7b68ee',
  mediumspringgreen: '#00fa9a',
  mediumturquoise: '#48d1cc',
  mediumvioletred: '#c71585',
  midnightblue: '#191970',
  mintcream: '#f5fffa',
  mistyrose: '#ffe4e1',
  moccasin: '#ffe4b5',
  navajowhite: '#ffdead',
  navy: '#000080',
  oldlace: '#fdf5e6',
  olive: '#808000',
  olivedrab: '#6b8e23',
  orange: '#ffa500',
  orangered: '#ff4500',
  orchid: '#da70d6',
  palegoldenrod: '#eee8aa',
  palegreen: '#98fb98',
  paleturquoise: '#afeeee',
  palevioletred: '#db7093',
  papayawhip: '#ffefd5',
  peachpuff: '#ffdab9',
  peru: '#cd853f',
  pink: '#ffc0cb',
  plum: '#dda0dd',
  powderblue: '#b0e0e6',
  purple: '#800080',
  rebeccapurple: '#663399',
  rosybrown: '#bc8f8f',
  royalblue: '#4169e1',
  saddlebrown: '#8b4513',
  salmon: '#fa8072',
  sandybrown: '#f4a460',
  seagreen: '#2e8b57',
  seashell: '#fff5ee',
  sienna: '#a0522d',
  silver: '#c0c0c0',
  skyblue: '#87ceeb',
  slateblue: '#6a5acd',
  slategray: '#708090',
  slategrey: '#708090',
  snow: '#fffafa',
  springgreen: '#00ff7f',
  steelblue: '#4682b4',
  tan: '#d2b48c',
  teal: '#008080',
  thistle: '#d8bfd8',
  tomato: '#ff6347',
  turquoise: '#40e0d0',
  violet: '#ee82ee',
  wheat: '#f5deb3',
  whitesmoke: '#f5f5f5',
  yellowgreen: '#9acd32',

  // Special values
  transparent: 'transparent',
  currentcolor: 'currentcolor'
};

/**
 * Parses a CSS color string into an RGBA color object.
 *
 * Supports multiple color formats:
 * - Hex: #rgb, #rrggbb, #rrggbbaa
 * - RGB: rgb(r, g, b)
 * - RGBA: rgba(r, g, b, a)
 * - HSL: hsl(h, s%, l%)
 * - HSLA: hsla(h, s%, l%, a)
 * - Named colors: red, blue, transparent, etc.
 *
 * @param color - CSS color string to parse
 * @returns RGBA color object with values 0-1, or null if parsing fails
 *
 * @example
 * parseColor('#ff0000'); // { r: 1, g: 0, b: 0, a: 1 }
 * parseColor('rgba(255, 128, 0, 0.5)'); // { r: 1, g: 0.5, b: 0, a: 0.5 }
 * parseColor('transparent'); // { r: 0, g: 0, b: 0, a: 0 }
 */
export function parseColor(color: string): RGBAColor | null {
  if (!color || typeof color !== 'string') {
    return null;
  }

  // Normalize the color string
  const normalized = color.trim().toLowerCase();

  // Handle transparent
  if (normalized === 'transparent') {
    return { r: 0, g: 0, b: 0, a: 0 };
  }

  // Handle currentcolor (can't be resolved without context)
  if (normalized === 'currentcolor' || normalized === 'inherit') {
    return null;
  }

  // Try named color
  const namedHex = NAMED_COLORS[normalized];
  if (namedHex && namedHex !== 'transparent' && namedHex !== 'currentcolor') {
    return parseHex(namedHex);
  }

  // Try hex color
  if (normalized.startsWith('#')) {
    return parseHex(normalized);
  }

  // Try rgb/rgba
  if (normalized.startsWith('rgb')) {
    return parseRGB(normalized);
  }

  // Try hsl/hsla
  if (normalized.startsWith('hsl')) {
    return parseHSL(normalized);
  }

  return null;
}

/**
 * Parses a hex color string to RGBA.
 *
 * @param hex - Hex color string (#rgb, #rrggbb, or #rrggbbaa)
 * @returns RGBA color object or null if invalid
 */
function parseHex(hex: string): RGBAColor | null {
  // Remove the # prefix
  let value = hex.replace('#', '');

  // Expand shorthand (#rgb → #rrggbb, #rgba → #rrggbbaa)
  if (value.length === 3) {
    value = value[0] + value[0] + value[1] + value[1] + value[2] + value[2];
  } else if (value.length === 4) {
    value = value[0] + value[0] + value[1] + value[1] + value[2] + value[2] + value[3] + value[3];
  }

  // Validate length
  if (value.length !== 6 && value.length !== 8) {
    return null;
  }

  // Parse components
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  const a = value.length === 8 ? parseInt(value.slice(6, 8), 16) / 255 : 1;

  // Validate parsed values
  if (isNaN(r) || isNaN(g) || isNaN(b) || isNaN(a)) {
    return null;
  }

  return {
    r: r / 255,
    g: g / 255,
    b: b / 255,
    a: a
  };
}

/**
 * Parses an RGB or RGBA color string to RGBA.
 *
 * @param rgb - RGB/RGBA color string
 * @returns RGBA color object or null if invalid
 */
function parseRGB(rgb: string): RGBAColor | null {
  // Match rgb(r, g, b) or rgba(r, g, b, a)
  // Also handles modern syntax: rgb(r g b / a)
  const match = rgb.match(
    /rgba?\s*\(\s*(\d+(?:\.\d+)?%?)\s*[,\s]\s*(\d+(?:\.\d+)?%?)\s*[,\s]\s*(\d+(?:\.\d+)?%?)(?:\s*[,\/]\s*(\d*\.?\d+%?))?\s*\)/
  );

  if (!match) {
    return null;
  }

  // Parse RGB values (handle both number and percentage)
  const parseValue = (val: string): number => {
    if (val.endsWith('%')) {
      return parseFloat(val) / 100;
    }
    return parseFloat(val) / 255;
  };

  const r = parseValue(match[1]);
  const g = parseValue(match[2]);
  const b = parseValue(match[3]);

  // Parse alpha (default to 1)
  let a = 1;
  if (match[4]) {
    if (match[4].endsWith('%')) {
      a = parseFloat(match[4]) / 100;
    } else {
      a = parseFloat(match[4]);
    }
  }

  // Validate and clamp values
  if (isNaN(r) || isNaN(g) || isNaN(b) || isNaN(a)) {
    return null;
  }

  return {
    r: Math.max(0, Math.min(1, r)),
    g: Math.max(0, Math.min(1, g)),
    b: Math.max(0, Math.min(1, b)),
    a: Math.max(0, Math.min(1, a))
  };
}

/**
 * Parses an HSL or HSLA color string to RGBA.
 *
 * @param hsl - HSL/HSLA color string
 * @returns RGBA color object or null if invalid
 */
function parseHSL(hsl: string): RGBAColor | null {
  // Match hsl(h, s%, l%) or hsla(h, s%, l%, a)
  // Also handles modern syntax: hsl(h s% l% / a)
  const match = hsl.match(
    /hsla?\s*\(\s*(\d+(?:\.\d+)?(?:deg)?)\s*[,\s]\s*(\d+(?:\.\d+)?)%\s*[,\s]\s*(\d+(?:\.\d+)?)%(?:\s*[,\/]\s*(\d*\.?\d+%?))?\s*\)/
  );

  if (!match) {
    return null;
  }

  // Parse HSL values
  let h = parseFloat(match[1]) / 360; // Normalize to 0-1
  const s = parseFloat(match[2]) / 100;
  const l = parseFloat(match[3]) / 100;

  // Parse alpha
  let a = 1;
  if (match[4]) {
    if (match[4].endsWith('%')) {
      a = parseFloat(match[4]) / 100;
    } else {
      a = parseFloat(match[4]);
    }
  }

  // Validate values
  if (isNaN(h) || isNaN(s) || isNaN(l) || isNaN(a)) {
    return null;
  }

  // Normalize hue to 0-1
  h = ((h % 1) + 1) % 1;

  // Convert HSL to RGB
  const rgb = hslToRgb(h, s, l);

  return {
    r: rgb.r,
    g: rgb.g,
    b: rgb.b,
    a: Math.max(0, Math.min(1, a))
  };
}

/**
 * Converts HSL values to RGB.
 *
 * @param h - Hue (0-1)
 * @param s - Saturation (0-1)
 * @param l - Lightness (0-1)
 * @returns RGB values (0-1)
 */
function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  let r: number, g: number, b: number;

  if (s === 0) {
    // Achromatic (gray)
    r = g = b = l;
  } else {
    const hue2rgb = (p: number, q: number, t: number): number => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };

    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;

    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }

  return { r, g, b };
}

/**
 * Converts an RGBA color to a Figma-compatible RGB object.
 *
 * @param color - RGBA color object
 * @returns Figma RGB object (values 0-1)
 */
export function toFigmaRGB(color: RGBAColor): RGB {
  return {
    r: color.r,
    g: color.g,
    b: color.b
  };
}

/**
 * Converts an RGBA color to a Figma-compatible RGBA object.
 *
 * @param color - RGBA color object
 * @returns Figma RGBA object (values 0-1)
 */
export function toFigmaRGBA(color: RGBAColor): RGBA {
  return {
    r: color.r,
    g: color.g,
    b: color.b,
    a: color.a
  };
}

/**
 * Creates a Figma solid paint from a color string.
 *
 * @param color - CSS color string
 * @returns Figma SolidPaint object or null if color is invalid/transparent
 */
export function createSolidPaint(color: string): SolidPaint | null {
  const parsed = parseColor(color);

  if (!parsed || parsed.a === 0) {
    return null;
  }

  return {
    type: 'SOLID',
    color: toFigmaRGB(parsed),
    opacity: parsed.a
  };
}

/**
 * Checks if a color string represents a valid, visible color.
 *
 * @param color - CSS color string to check
 * @returns True if the color is valid and not fully transparent
 */
export function isValidColor(color: string): boolean {
  const parsed = parseColor(color);
  return parsed !== null && parsed.a > 0;
}
