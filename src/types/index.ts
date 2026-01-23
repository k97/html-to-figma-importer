/**
 * HTML to Figma Importer - Type Definitions
 *
 * This file contains all shared type definitions used throughout the plugin.
 * Types are organized by domain: parsing, styling, conversion, and messaging.
 */

// =============================================================================
// CONVERSION STAGES & PROGRESS
// =============================================================================

/**
 * Represents the different stages of the HTML to Figma conversion process.
 * Each stage has an associated progress range for accurate progress reporting.
 */
export type ConversionStage =
  | 'parsing'           // 0-15%: Parse HTML structure
  | 'extracting-styles' // 15-30%: Extract CSS styles
  | 'creating-nodes'    // 30-50%: Create Figma nodes
  | 'applying-styles'   // 50-75%: Apply styles to nodes
  | 'converting-layouts'// 75-90%: Convert flexbox to Auto Layout
  | 'finalizing';       // 90-100%: Finalize and add to canvas

/**
 * Progress range configuration for each conversion stage.
 */
export interface StageProgressRange {
  start: number;
  end: number;
}

/**
 * Maps conversion stages to their progress percentage ranges.
 */
export const STAGE_PROGRESS_RANGES: Record<ConversionStage, StageProgressRange> = {
  'parsing': { start: 0, end: 15 },
  'extracting-styles': { start: 15, end: 30 },
  'creating-nodes': { start: 30, end: 50 },
  'applying-styles': { start: 50, end: 75 },
  'converting-layouts': { start: 75, end: 90 },
  'finalizing': { start: 90, end: 100 }
};

// =============================================================================
// LOGGING & ERROR HANDLING
// =============================================================================

/**
 * Log entry severity levels for the logging system.
 * - info: General progress information
 * - warning: Non-blocking issues that don't stop conversion
 * - error: Critical errors that may affect conversion quality
 * - success: Successful completion messages
 */
export type LogLevel = 'info' | 'warning' | 'error' | 'success';

/**
 * Represents a single log entry in the conversion process.
 */
export interface LogEntry {
  /** Timestamp when the log was created */
  timestamp: number;
  /** Severity level of the log entry */
  level: LogLevel;
  /** Human-readable message */
  message: string;
  /** Optional additional details for debugging */
  details?: string;
  /** The conversion stage when this log was created */
  stage?: ConversionStage;
}

// =============================================================================
// PARSED HTML STRUCTURES
// =============================================================================

/**
 * Represents a parsed HTML element with all relevant attributes.
 * This is the intermediate representation between raw HTML and Figma nodes.
 */
export interface ParsedNode {
  /** HTML tag name (e.g., 'div', 'span', 'p') */
  tagName: string;
  /** Element ID attribute if present */
  id?: string;
  /** Element class names */
  classNames: string[];
  /** Computed/extracted styles for this element */
  styles: ParsedStyles;
  /** Text content (for text nodes only) */
  textContent?: string;
  /** Child elements */
  children: ParsedNode[];
  /** Additional HTML attributes */
  attributes: Record<string, string>;
  /** Whether this node is a text-only node */
  isTextNode: boolean;
  /** Original HTML for debugging */
  originalHTML?: string;
}

/**
 * Extracted CSS styles from an HTML element.
 * All values are strings as parsed from CSS.
 */
export interface ParsedStyles {
  // Layout
  display?: string;
  position?: string;
  top?: string;
  right?: string;
  bottom?: string;
  left?: string;
  zIndex?: string;
  float?: string;
  clear?: string;

  // Flexbox
  flexDirection?: string;
  flexWrap?: string;
  justifyContent?: string;
  alignItems?: string;
  alignContent?: string;
  gap?: string;
  rowGap?: string;
  columnGap?: string;
  flex?: string;
  flexGrow?: string;
  flexShrink?: string;
  flexBasis?: string;
  alignSelf?: string;
  justifySelf?: string;
  order?: string;

  // CSS Grid
  gridTemplateColumns?: string;
  gridTemplateRows?: string;
  gridTemplateAreas?: string;
  gridTemplate?: string;
  gridColumnGap?: string;
  gridRowGap?: string;
  gridGap?: string;
  gridAutoColumns?: string;
  gridAutoRows?: string;
  gridAutoFlow?: string;
  gridColumn?: string;
  gridRow?: string;
  gridColumnStart?: string;
  gridColumnEnd?: string;
  gridRowStart?: string;
  gridRowEnd?: string;
  gridArea?: string;
  placeItems?: string;
  placeContent?: string;
  placeSelf?: string;

  // Dimensions
  width?: string;
  height?: string;
  minWidth?: string;
  minHeight?: string;
  maxWidth?: string;
  maxHeight?: string;
  aspectRatio?: string;

  // Spacing
  margin?: string;
  marginTop?: string;
  marginRight?: string;
  marginBottom?: string;
  marginLeft?: string;
  marginInline?: string;
  marginBlock?: string;
  padding?: string;
  paddingTop?: string;
  paddingRight?: string;
  paddingBottom?: string;
  paddingLeft?: string;
  paddingInline?: string;
  paddingBlock?: string;

  // Typography
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: string;
  fontStyle?: string;
  fontVariant?: string;
  lineHeight?: string;
  letterSpacing?: string;
  wordSpacing?: string;
  textAlign?: string;
  textDecoration?: string;
  textDecorationColor?: string;
  textDecorationStyle?: string;
  textDecorationLine?: string;
  textTransform?: string;
  textIndent?: string;
  textShadow?: string;
  textOverflow?: string;
  verticalAlign?: string;
  color?: string;

  // Background
  backgroundColor?: string;
  backgroundImage?: string;
  backgroundSize?: string;
  backgroundPosition?: string;
  backgroundRepeat?: string;
  backgroundClip?: string;
  backgroundOrigin?: string;
  backgroundAttachment?: string;
  background?: string;

  // Border
  border?: string;
  borderWidth?: string;
  borderStyle?: string;
  borderColor?: string;
  borderTop?: string;
  borderTopWidth?: string;
  borderTopStyle?: string;
  borderTopColor?: string;
  borderRight?: string;
  borderRightWidth?: string;
  borderRightStyle?: string;
  borderRightColor?: string;
  borderBottom?: string;
  borderBottomWidth?: string;
  borderBottomStyle?: string;
  borderBottomColor?: string;
  borderLeft?: string;
  borderLeftWidth?: string;
  borderLeftStyle?: string;
  borderLeftColor?: string;
  borderRadius?: string;
  borderTopLeftRadius?: string;
  borderTopRightRadius?: string;
  borderBottomLeftRadius?: string;
  borderBottomRightRadius?: string;
  borderImage?: string;

  // Outline
  outline?: string;
  outlineWidth?: string;
  outlineStyle?: string;
  outlineColor?: string;
  outlineOffset?: string;

  // Effects
  opacity?: string;
  boxShadow?: string;
  overflow?: string;
  overflowX?: string;
  overflowY?: string;
  mixBlendMode?: string;
  isolation?: string;

  // Transforms
  transform?: string;
  transformOrigin?: string;
  transformStyle?: string;
  perspective?: string;
  perspectiveOrigin?: string;
  rotate?: string;
  scale?: string;
  translate?: string;

  // Filters
  filter?: string;
  backdropFilter?: string;

  // Clip & Mask
  clipPath?: string;
  mask?: string;
  maskImage?: string;

  // Object fit (for images)
  objectFit?: string;
  objectPosition?: string;

  // Other
  cursor?: string;
  visibility?: string;
  whiteSpace?: string;
  wordBreak?: string;
  wordWrap?: string;
  overflowWrap?: string;
  listStyleType?: string;
  listStylePosition?: string;
  listStyleImage?: string;
  listStyle?: string;
  borderCollapse?: string;
  borderSpacing?: string;
  tableLayout?: string;
  captionSide?: string;
  emptyCells?: string;
  content?: string;
  quotes?: string;
  counterReset?: string;
  counterIncrement?: string;
  resize?: string;
  userSelect?: string;
  pointerEvents?: string;
  touchAction?: string;
  scrollBehavior?: string;
  scrollSnapType?: string;
  scrollSnapAlign?: string;

  // Allow any additional properties for extensibility
  [key: string]: string | undefined;
}

// =============================================================================
// CONVERSION OPTIONS
// =============================================================================

/**
 * User-configurable options for the conversion process.
 */
export interface ConversionOptions {
  /** Whether to convert flexbox to Figma Auto Layout */
  enableAutoLayout: boolean;
  /** Whether to create text styles from CSS typography */
  createTextStyles: boolean;
  /** Whether to create components from repeated elements */
  createComponents: boolean;
  /** Maximum depth to parse (prevents infinite loops) */
  maxDepth: number;
  /** Whether to include hidden elements */
  includeHidden: boolean;
  /** Default font to use when specified font is unavailable */
  defaultFont: string;
  /** Whether to fetch and embed images locally */
  fetchImages: boolean;
  /** Maximum concurrent image fetches */
  maxConcurrentFetches: number;
  /** Timeout for image fetches in milliseconds */
  imageFetchTimeout: number;
  /** Base URL for resolving relative image paths */
  baseURL?: string;
  /** Frame size preset for the container */
  frameSize?: 'mobile' | 'tablet' | 'desktop' | 'auto';
  /** Custom frame width (overrides frameSize) */
  frameWidth?: number;
  /** Custom frame height (overrides frameSize) */
  frameHeight?: number;
}

/**
 * Default conversion options.
 */
export const DEFAULT_CONVERSION_OPTIONS: ConversionOptions = {
  enableAutoLayout: true,
  createTextStyles: false,
  createComponents: false,
  maxDepth: 50,
  includeHidden: false,
  defaultFont: 'Roboto',
  fetchImages: true,
  maxConcurrentFetches: 5,
  imageFetchTimeout: 10000
};

// =============================================================================
// UI-PLUGIN MESSAGING
// =============================================================================

/**
 * Message types for communication between UI and plugin code.
 */
export type MessageType =
  | 'convert-html'
  | 'fetch-url'
  | 'progress-update'
  | 'log-entry'
  | 'conversion-complete'
  | 'conversion-error'
  | 'cancel-conversion';

/**
 * Base message structure for UI-plugin communication.
 */
export interface BaseMessage {
  type: MessageType;
}

/**
 * Message to start HTML conversion (UI → Plugin).
 */
export interface ConvertHTMLMessage extends BaseMessage {
  type: 'convert-html';
  html: string;
  fileName?: string;
  options: ConversionOptions;
}

/**
 * Message to fetch HTML from URL (UI → Plugin).
 */
export interface FetchURLMessage extends BaseMessage {
  type: 'fetch-url';
  url: string;
  options: ConversionOptions;
}

/**
 * Progress update message (Plugin → UI).
 */
export interface ProgressUpdateMessage extends BaseMessage {
  type: 'progress-update';
  progress: number;
  stage: ConversionStage;
  message: string;
}

/**
 * Log entry message (Plugin → UI).
 */
export interface LogEntryMessage extends BaseMessage {
  type: 'log-entry';
  entry: LogEntry;
}

/**
 * Conversion complete message (Plugin → UI).
 */
export interface ConversionCompleteMessage extends BaseMessage {
  type: 'conversion-complete';
  stats: ConversionStats;
}

/**
 * Conversion error message (Plugin → UI).
 */
export interface ConversionErrorMessage extends BaseMessage {
  type: 'conversion-error';
  error: string;
  details?: string;
}

/**
 * Cancel conversion message (UI → Plugin).
 */
export interface CancelConversionMessage extends BaseMessage {
  type: 'cancel-conversion';
}

/**
 * Union type for all possible messages.
 */
export type PluginMessage =
  | ConvertHTMLMessage
  | FetchURLMessage
  | ProgressUpdateMessage
  | LogEntryMessage
  | ConversionCompleteMessage
  | ConversionErrorMessage
  | CancelConversionMessage;

// =============================================================================
// CONVERSION RESULTS
// =============================================================================

/**
 * Statistics about the conversion process.
 */
export interface ConversionStats {
  /** Total number of HTML elements processed */
  totalElements: number;
  /** Number of Figma nodes created */
  nodesCreated: number;
  /** Number of text nodes created */
  textNodesCreated: number;
  /** Number of frames with Auto Layout */
  autoLayoutFrames: number;
  /** Number of images fetched and embedded */
  imagesEmbedded: number;
  /** Number of images that failed to load */
  imagesFailed: number;
  /** Number of warnings during conversion */
  warnings: number;
  /** Number of errors during conversion */
  errors: number;
  /** Total conversion time in milliseconds */
  conversionTime: number;
}

/**
 * Result of the conversion process.
 */
export interface ConversionResult {
  /** Whether the conversion was successful */
  success: boolean;
  /** The root Figma node created */
  rootNode?: SceneNode;
  /** Conversion statistics */
  stats: ConversionStats;
  /** All log entries from the conversion */
  logs: LogEntry[];
}

// =============================================================================
// COLOR TYPES
// =============================================================================

/**
 * Represents a parsed RGBA color.
 */
export interface RGBAColor {
  r: number; // 0-1
  g: number; // 0-1
  b: number; // 0-1
  a: number; // 0-1
}

// =============================================================================
// CONSTANTS
// =============================================================================

/** Default font family when specified font is unavailable */
export const DEFAULT_FONT = 'Inter';

/** Maximum parsing depth to prevent infinite loops */
export const MAX_DEPTH = 50;

/** HTML elements that should be skipped during parsing */
export const SKIP_ELEMENTS = new Set([
  'script',
  'style',
  'link',
  'meta',
  'head',
  'noscript',
  'template'
]);

/** HTML elements that are typically inline */
export const INLINE_ELEMENTS = new Set([
  'span',
  'a',
  'strong',
  'em',
  'b',
  'i',
  'u',
  'small',
  'sub',
  'sup',
  'mark',
  'code',
  'kbd',
  'var',
  'abbr',
  'cite',
  'q'
]);

/** HTML elements that contain text content */
export const TEXT_ELEMENTS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'span',
  'a',
  'label',
  'li',
  'td',
  'th',
  'caption',
  'figcaption',
  'blockquote',
  'pre',
  'code'
]);
