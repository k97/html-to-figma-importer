/**
 * HTML to Figma Importer - Utilities Index
 *
 * Re-exports all utility modules for convenient importing.
 *
 * @module utils
 */

export { Logger } from './logger';
export type { LogCallback } from './logger';

export {
  parseColor,
  toFigmaRGB,
  toFigmaRGBA,
  createSolidPaint,
  isValidColor
} from './colors';
