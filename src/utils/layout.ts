/**
 * HTML to Figma Importer - Layout Utilities
 *
 * Handles conversion of CSS layout properties (flexbox, grid) to Figma Auto Layout.
 * Maps CSS flexbox properties to their Figma equivalents.
 *
 * @module utils/layout
 */

import type { ParsedStyles } from '../types';

/**
 * Auto Layout configuration derived from CSS styles.
 */
export interface AutoLayoutConfig {
  /** Whether Auto Layout should be enabled */
  enabled: boolean;
  /** Layout mode: horizontal or vertical */
  layoutMode: 'HORIZONTAL' | 'VERTICAL';
  /** Spacing between items */
  itemSpacing: number;
  /** Padding around the container */
  padding: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  /** Primary axis alignment (justify-content) */
  primaryAxisAlignItems: 'MIN' | 'CENTER' | 'MAX' | 'SPACE_BETWEEN';
  /** Counter axis alignment (align-items) */
  counterAxisAlignItems: 'MIN' | 'CENTER' | 'MAX';
  /** Counter axis sizing mode */
  counterAxisSizingMode: 'FIXED' | 'AUTO';
  /** Primary axis sizing mode */
  primaryAxisSizingMode: 'FIXED' | 'AUTO';
  /** Layout wrap */
  layoutWrap: 'NO_WRAP' | 'WRAP';
}

/**
 * Determines if a node should use Auto Layout based on its styles.
 *
 * @param styles - Parsed CSS styles
 * @returns True if Auto Layout should be applied
 */
export function shouldUseAutoLayout(styles: ParsedStyles): boolean {
  return styles.display === 'flex' || styles.display === 'inline-flex';
}

/**
 * Converts CSS flexbox properties to Figma Auto Layout configuration.
 *
 * @param styles - Parsed CSS styles
 * @returns Auto Layout configuration
 */
export function convertFlexboxToAutoLayout(styles: ParsedStyles): AutoLayoutConfig {
  const layoutMode = getLayoutMode(styles.flexDirection);

  // Determine sizing modes based on explicit dimensions
  const hasExplicitWidth = Boolean(styles.width && !styles.width.includes('%'));
  const hasExplicitHeight = Boolean(styles.height && !styles.height.includes('%'));
  const hasMaxWidth = Boolean(styles.maxWidth);

  // For horizontal layouts, width is primary axis, height is counter axis
  // For vertical layouts, height is primary axis, width is counter axis
  const isHorizontal = layoutMode === 'HORIZONTAL';

  const primaryAxisSizingMode = isHorizontal
    ? (hasExplicitWidth || hasMaxWidth ? 'FIXED' : 'AUTO')
    : (hasExplicitHeight ? 'FIXED' : 'AUTO');

  const counterAxisSizingMode = isHorizontal
    ? (hasExplicitHeight ? 'FIXED' : 'AUTO')
    : (hasExplicitWidth || hasMaxWidth ? 'FIXED' : 'AUTO');

  const config: AutoLayoutConfig = {
    enabled: shouldUseAutoLayout(styles),
    layoutMode,
    itemSpacing: parseGap(styles.gap || styles.rowGap || '0'),
    padding: parsePadding(styles),
    primaryAxisAlignItems: getPrimaryAxisAlignment(styles.justifyContent),
    counterAxisAlignItems: getCounterAxisAlignment(styles.alignItems),
    counterAxisSizingMode,
    primaryAxisSizingMode,
    layoutWrap: getLayoutWrap(styles.flexWrap)
  };

  return config;
}

/**
 * Applies Auto Layout configuration to a Figma frame.
 *
 * @param frame - Figma frame node
 * @param config - Auto Layout configuration
 */
export function applyAutoLayout(frame: FrameNode, config: AutoLayoutConfig): void {
  if (!config.enabled) return;

  try {
    // Enable Auto Layout
    frame.layoutMode = config.layoutMode;

    // Set spacing
    frame.itemSpacing = config.itemSpacing;

    // Set padding
    frame.paddingTop = config.padding.top;
    frame.paddingRight = config.padding.right;
    frame.paddingBottom = config.padding.bottom;
    frame.paddingLeft = config.padding.left;

    // Set alignment
    frame.primaryAxisAlignItems = config.primaryAxisAlignItems;
    frame.counterAxisAlignItems = config.counterAxisAlignItems;

    // Set sizing modes
    frame.primaryAxisSizingMode = config.primaryAxisSizingMode;
    frame.counterAxisSizingMode = config.counterAxisSizingMode;

    // Set wrap mode
    frame.layoutWrap = config.layoutWrap;
  } catch (error) {
    console.error('Failed to apply Auto Layout:', error);
  }
}

/**
 * Converts CSS flex-direction to Figma layout mode.
 *
 * @param flexDirection - CSS flex-direction value
 * @returns Figma layout mode
 */
function getLayoutMode(flexDirection: string | undefined): 'HORIZONTAL' | 'VERTICAL' {
  if (!flexDirection) return 'HORIZONTAL';

  switch (flexDirection) {
    case 'row':
    case 'row-reverse':
      return 'HORIZONTAL';
    case 'column':
    case 'column-reverse':
      return 'VERTICAL';
    default:
      return 'HORIZONTAL';
  }
}

/**
 * Converts CSS justify-content to Figma primary axis alignment.
 *
 * @param justifyContent - CSS justify-content value
 * @returns Figma primary axis alignment
 */
function getPrimaryAxisAlignment(
  justifyContent: string | undefined
): 'MIN' | 'CENTER' | 'MAX' | 'SPACE_BETWEEN' {
  if (!justifyContent) return 'MIN';

  switch (justifyContent) {
    case 'flex-start':
    case 'start':
      return 'MIN';
    case 'center':
      return 'CENTER';
    case 'flex-end':
    case 'end':
      return 'MAX';
    case 'space-between':
      return 'SPACE_BETWEEN';
    default:
      return 'MIN';
  }
}

/**
 * Converts CSS align-items to Figma counter axis alignment.
 *
 * @param alignItems - CSS align-items value
 * @returns Figma counter axis alignment
 */
function getCounterAxisAlignment(
  alignItems: string | undefined
): 'MIN' | 'CENTER' | 'MAX' {
  if (!alignItems) return 'MIN';

  switch (alignItems) {
    case 'flex-start':
    case 'start':
      return 'MIN';
    case 'center':
      return 'CENTER';
    case 'flex-end':
    case 'end':
      return 'MAX';
    case 'stretch':
      return 'MIN'; // Stretch is handled differently in Figma
    default:
      return 'MIN';
  }
}

/**
 * Converts CSS flex-wrap to Figma layout wrap.
 *
 * @param flexWrap - CSS flex-wrap value
 * @returns Figma layout wrap mode
 */
function getLayoutWrap(flexWrap: string | undefined): 'NO_WRAP' | 'WRAP' {
  if (!flexWrap) return 'NO_WRAP';

  switch (flexWrap) {
    case 'wrap':
    case 'wrap-reverse':
      return 'WRAP';
    case 'nowrap':
    default:
      return 'NO_WRAP';
  }
}

/**
 * Parses CSS gap property to pixel value.
 *
 * @param gap - CSS gap value
 * @returns Gap in pixels
 */
function parseGap(gap: string): number {
  if (!gap) return 0;

  const value = parseFloat(gap);
  if (isNaN(value)) return 0;

  // Handle different units
  if (gap.includes('px')) return value;
  if (gap.includes('em') || gap.includes('rem')) return value * 16;

  return value;
}

/**
 * Parses CSS padding properties.
 *
 * @param styles - Parsed CSS styles
 * @returns Padding values
 */
function parsePadding(styles: ParsedStyles): {
  top: number;
  right: number;
  bottom: number;
  left: number;
} {
  const padding = {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0
  };

  // Handle shorthand padding
  if (styles.padding) {
    const values = parsePaddingShorthand(styles.padding);
    return values;
  }

  // Handle individual padding properties
  padding.top = parseSize(styles.paddingTop);
  padding.right = parseSize(styles.paddingRight);
  padding.bottom = parseSize(styles.paddingBottom);
  padding.left = parseSize(styles.paddingLeft);

  return padding;
}

/**
 * Parses CSS padding shorthand.
 *
 * @param padding - CSS padding shorthand value
 * @returns Padding values
 */
function parsePaddingShorthand(padding: string): {
  top: number;
  right: number;
  bottom: number;
  left: number;
} {
  const parts = padding.split(/\s+/).map(p => parseSize(p));

  if (parts.length === 1) {
    return { top: parts[0], right: parts[0], bottom: parts[0], left: parts[0] };
  } else if (parts.length === 2) {
    return { top: parts[0], right: parts[1], bottom: parts[0], left: parts[1] };
  } else if (parts.length === 3) {
    return { top: parts[0], right: parts[1], bottom: parts[2], left: parts[1] };
  } else if (parts.length >= 4) {
    return { top: parts[0], right: parts[1], bottom: parts[2], left: parts[3] };
  }

  return { top: 0, right: 0, bottom: 0, left: 0 };
}

/**
 * Parses a CSS size value to pixels.
 *
 * @param value - CSS size value
 * @returns Size in pixels
 */
function parseSize(value: string | undefined): number {
  if (!value) return 0;

  const num = parseFloat(value);
  if (isNaN(num)) return 0;

  // Handle different units
  if (value.includes('px')) return num;
  if (value.includes('em') || value.includes('rem')) return num * 16;

  return num;
}

/**
 * Configures child layout properties for flex items.
 *
 * @param node - Figma node (child in a flex container)
 * @param styles - Parsed CSS styles of the child
 */
export function applyFlexItemProperties(node: SceneNode, styles: ParsedStyles): void {
  if (!('layoutAlign' in node)) return;

  let applied = false;

  // Handle flex-grow
  if (styles.flex || styles.flexGrow) {
    const flexGrow = parseFloat(styles.flex || styles.flexGrow || '0');
    if (flexGrow > 0) {
      node.layoutGrow = 1;
      applied = true;
      console.log(`  → Applied flex-grow: 1 to ${node.name}`);
    } else {
      node.layoutGrow = 0;
    }
  }

  // Handle align-self
  if (styles.alignSelf) {
    applied = true;
    switch (styles.alignSelf) {
      case 'flex-start':
      case 'start':
        node.layoutAlign = 'MIN';
        console.log(`  → Applied align-self: MIN to ${node.name}`);
        break;
      case 'center':
        node.layoutAlign = 'CENTER';
        console.log(`  → Applied align-self: CENTER to ${node.name}`);
        break;
      case 'flex-end':
      case 'end':
        node.layoutAlign = 'MAX';
        console.log(`  → Applied align-self: MAX to ${node.name}`);
        break;
      case 'stretch':
        node.layoutAlign = 'STRETCH';
        console.log(`  → Applied align-self: STRETCH to ${node.name}`);
        break;
    }
  }

  if (applied) {
    console.log(`  ✓ Flex item properties applied to ${node.name}`);
  }
}
