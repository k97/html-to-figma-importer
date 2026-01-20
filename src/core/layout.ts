/**
 * HTML to Figma Importer - Layout Engine
 *
 * Converts CSS flexbox layouts to Figma Auto Layout. Handles flex
 * direction, alignment, gaps, and sizing constraints.
 *
 * @module core/layout
 */

import type { ParsedNode, ParsedStyles, ConversionOptions } from '../types';
import { Logger } from '../utils/logger';
import { StyleExtractor } from './styles';

/**
 * Progress callback type for reporting layout conversion progress.
 */
export type LayoutProgressCallback = (progress: number) => void;

/**
 * Flexbox direction mapping to Figma layout direction.
 */
const FLEX_DIRECTION_MAP: Record<string, 'HORIZONTAL' | 'VERTICAL'> = {
  'row': 'HORIZONTAL',
  'row-reverse': 'HORIZONTAL',
  'column': 'VERTICAL',
  'column-reverse': 'VERTICAL'
};

/**
 * Flexbox alignment mapping for main axis (justify-content).
 */
const JUSTIFY_CONTENT_MAP: Record<string, 'MIN' | 'CENTER' | 'MAX' | 'SPACE_BETWEEN'> = {
  'flex-start': 'MIN',
  'start': 'MIN',
  'center': 'CENTER',
  'flex-end': 'MAX',
  'end': 'MAX',
  'space-between': 'SPACE_BETWEEN',
  'space-around': 'SPACE_BETWEEN', // Approximation
  'space-evenly': 'SPACE_BETWEEN'  // Approximation
};

/**
 * Flexbox alignment mapping for cross axis (align-items).
 */
const ALIGN_ITEMS_MAP: Record<string, 'MIN' | 'CENTER' | 'MAX'> = {
  'flex-start': 'MIN',
  'start': 'MIN',
  'center': 'CENTER',
  'flex-end': 'MAX',
  'end': 'MAX',
  'stretch': 'MIN', // Closest approximation
  'baseline': 'MIN' // Closest approximation
};

/**
 * LayoutEngine class for converting CSS layouts to Figma Auto Layout.
 *
 * Detects flexbox containers and converts them to Figma's Auto Layout
 * with appropriate direction, alignment, and spacing properties.
 *
 * @example
 * const engine = new LayoutEngine(logger, options);
 * await engine.convertLayouts(rootNode, parsedTree, (progress) => {
 *   console.log(`Progress: ${progress * 100}%`);
 * });
 */
export class LayoutEngine {
  /** Logger instance for progress and error reporting */
  private logger: Logger;

  /** Conversion options */
  private options: ConversionOptions;

  /** Style extractor for parsing helper methods */
  private styleExtractor: StyleExtractor;

  /** Count of Auto Layout frames created */
  private autoLayoutCount = 0;

  /**
   * Creates a new LayoutEngine instance.
   *
   * @param logger - Logger instance for reporting
   * @param options - Conversion options
   */
  constructor(logger: Logger, options: ConversionOptions) {
    this.logger = logger;
    this.options = options;
    this.styleExtractor = new StyleExtractor(logger);
  }

  /**
   * Converts layouts in the Figma node tree to Auto Layout where applicable.
   *
   * @param rootNode - Root Figma node
   * @param parsedTree - Root parsed node
   * @param onProgress - Optional progress callback (0-1)
   */
  async convertLayouts(
    rootNode: SceneNode,
    parsedTree: ParsedNode,
    onProgress?: LayoutProgressCallback
  ): Promise<void> {
    this.autoLayoutCount = 0;

    // Count total nodes for progress
    const totalNodes = this.countNodes(parsedTree);
    let processedNodes = 0;

    // Build node mapping
    const nodeMap = this.buildNodeMap(rootNode, parsedTree);

    // Process nodes bottom-up (children first, then parents)
    // This ensures children are properly sized before parent applies Auto Layout
    const nodeEntries = Array.from(nodeMap.entries());

    // Sort by depth (deeper nodes first)
    const sortedEntries = this.sortByDepth(nodeEntries, parsedTree);

    for (const [parsed, figmaNode] of sortedEntries) {
      await this.processNodeLayout(figmaNode, parsed);

      processedNodes++;
      if (onProgress) {
        onProgress(processedNodes / totalNodes);
      }
    }
  }

  /**
   * Sorts node entries by depth (deepest first).
   *
   * @param entries - Array of [ParsedNode, SceneNode] entries
   * @param root - Root parsed node
   * @returns Sorted entries
   */
  private sortByDepth(
    entries: Array<[ParsedNode, SceneNode]>,
    root: ParsedNode
  ): Array<[ParsedNode, SceneNode]> {
    // Build depth map
    const depthMap = new Map<ParsedNode, number>();

    const traverse = (node: ParsedNode, depth: number): void => {
      depthMap.set(node, depth);
      for (const child of node.children) {
        traverse(child, depth + 1);
      }
    };

    traverse(root, 0);

    // Sort by depth (descending)
    return entries.sort((a, b) => {
      const depthA = depthMap.get(a[0]) || 0;
      const depthB = depthMap.get(b[0]) || 0;
      return depthB - depthA;
    });
  }

  /**
   * Builds a map of parsed nodes to their corresponding Figma nodes.
   *
   * @param figmaNode - Root Figma node
   * @param parsedNode - Root parsed node
   * @returns Map of parsed nodes to Figma nodes
   */
  private buildNodeMap(
    figmaNode: SceneNode,
    parsedNode: ParsedNode
  ): Map<ParsedNode, SceneNode> {
    const map = new Map<ParsedNode, SceneNode>();

    const traverse = (fNode: SceneNode, pNode: ParsedNode): void => {
      map.set(pNode, fNode);

      if ('children' in fNode && fNode.children && pNode.children) {
        const fChildren = fNode.children;
        const pChildren = pNode.children;

        for (let i = 0; i < Math.min(fChildren.length, pChildren.length); i++) {
          traverse(fChildren[i], pChildren[i]);
        }
      }
    };

    traverse(figmaNode, parsedNode);
    return map;
  }

  /**
   * Counts the total number of nodes in a tree.
   *
   * @param node - Root node
   * @returns Total node count
   */
  private countNodes(node: ParsedNode): number {
    let count = 1;
    for (const child of node.children) {
      count += this.countNodes(child);
    }
    return count;
  }

  /**
   * Processes layout for a single node.
   *
   * @param figmaNode - Figma node
   * @param parsed - Parsed HTML node
   */
  private async processNodeLayout(
    figmaNode: SceneNode,
    parsed: ParsedNode
  ): Promise<void> {
    // Only process frames
    if (figmaNode.type !== 'FRAME') {
      return;
    }

    const styles = parsed.styles;

    // Check if this is a flexbox container
    if (this.isFlexContainer(styles)) {
      this.applyAutoLayout(figmaNode, styles);
      this.autoLayoutCount++;
    }

    // Apply padding to all frames
    this.applyPadding(figmaNode, styles);

    // Apply sizing constraints
    this.applySizingConstraints(figmaNode, styles, parsed);
  }

  /**
   * Checks if styles indicate a flexbox container.
   *
   * @param styles - Parsed styles
   * @returns True if element is a flex container
   */
  private isFlexContainer(styles: ParsedStyles): boolean {
    return styles.display === 'flex' || styles.display === 'inline-flex';
  }

  /**
   * Applies Auto Layout properties to a frame.
   *
   * @param frame - Figma frame node
   * @param styles - Parsed styles
   */
  private applyAutoLayout(frame: FrameNode, styles: ParsedStyles): void {
    // Enable Auto Layout
    frame.layoutMode = FLEX_DIRECTION_MAP[styles.flexDirection || 'row'] || 'HORIZONTAL';

    // Handle reverse direction
    if (styles.flexDirection === 'row-reverse' || styles.flexDirection === 'column-reverse') {
      frame.layoutMode = FLEX_DIRECTION_MAP[styles.flexDirection];
      // Note: Figma doesn't have a direct reverse option, items would need to be reordered
      this.logger.warning(
        `Reverse flex direction approximated for ${frame.name}`,
        'converting-layouts'
      );
    }

    // Apply main axis alignment (justify-content)
    if (styles.justifyContent) {
      const primaryAlign = JUSTIFY_CONTENT_MAP[styles.justifyContent];
      if (primaryAlign) {
        frame.primaryAxisAlignItems = primaryAlign;
      }
    }

    // Apply cross axis alignment (align-items)
    if (styles.alignItems) {
      const counterAlign = ALIGN_ITEMS_MAP[styles.alignItems];
      if (counterAlign) {
        frame.counterAxisAlignItems = counterAlign;
      }
    }

    // Apply gap
    this.applyGap(frame, styles);

    // Set sizing behavior
    frame.primaryAxisSizingMode = 'AUTO';
    frame.counterAxisSizingMode = 'AUTO';

    // Handle flex-wrap (limited support)
    if (styles.flexWrap === 'wrap' || styles.flexWrap === 'wrap-reverse') {
      frame.layoutWrap = 'WRAP';
    }
  }

  /**
   * Applies gap spacing to an Auto Layout frame.
   *
   * @param frame - Figma frame node
   * @param styles - Parsed styles
   */
  private applyGap(frame: FrameNode, styles: ParsedStyles): void {
    // Handle gap shorthand
    if (styles.gap) {
      const gap = this.parsePixelValue(styles.gap);
      if (gap !== null) {
        frame.itemSpacing = gap;
      }
    }

    // Handle row-gap and column-gap
    if (styles.rowGap || styles.columnGap) {
      // Figma only has one itemSpacing, use the appropriate one based on direction
      const relevantGap = frame.layoutMode === 'VERTICAL'
        ? styles.rowGap
        : styles.columnGap;

      if (relevantGap) {
        const gap = this.parsePixelValue(relevantGap);
        if (gap !== null) {
          frame.itemSpacing = gap;
        }
      }
    }
  }

  /**
   * Applies padding to a frame.
   *
   * @param frame - Figma frame node
   * @param styles - Parsed styles
   */
  private applyPadding(frame: FrameNode, styles: ParsedStyles): void {
    // Handle shorthand padding
    if (styles.padding) {
      const padding = this.styleExtractor.parseSpacingShorthand(styles.padding);

      const top = this.parsePixelValue(padding.top) || 0;
      const right = this.parsePixelValue(padding.right) || 0;
      const bottom = this.parsePixelValue(padding.bottom) || 0;
      const left = this.parsePixelValue(padding.left) || 0;

      frame.paddingTop = top;
      frame.paddingRight = right;
      frame.paddingBottom = bottom;
      frame.paddingLeft = left;
      return;
    }

    // Handle individual padding properties
    if (styles.paddingTop) {
      frame.paddingTop = this.parsePixelValue(styles.paddingTop) || 0;
    }
    if (styles.paddingRight) {
      frame.paddingRight = this.parsePixelValue(styles.paddingRight) || 0;
    }
    if (styles.paddingBottom) {
      frame.paddingBottom = this.parsePixelValue(styles.paddingBottom) || 0;
    }
    if (styles.paddingLeft) {
      frame.paddingLeft = this.parsePixelValue(styles.paddingLeft) || 0;
    }
  }

  /**
   * Applies sizing constraints based on CSS properties.
   *
   * @param frame - Figma frame node
   * @param styles - Parsed styles
   * @param parsed - Parsed node
   */
  private applySizingConstraints(
    frame: FrameNode,
    styles: ParsedStyles,
    parsed: ParsedNode
  ): void {
    // Handle fixed width
    if (styles.width && !styles.width.includes('%')) {
      const width = this.parsePixelValue(styles.width);
      if (width !== null && width > 0) {
        // If Auto Layout, set fixed width
        if (frame.layoutMode !== 'NONE') {
          frame.primaryAxisSizingMode = 'FIXED';
          frame.resize(width, frame.height);
        }
      }
    }

    // Handle fixed height
    if (styles.height && !styles.height.includes('%')) {
      const height = this.parsePixelValue(styles.height);
      if (height !== null && height > 0) {
        if (frame.layoutMode !== 'NONE') {
          frame.counterAxisSizingMode = 'FIXED';
          frame.resize(frame.width, height);
        }
      }
    }

    // Handle min/max constraints
    if (styles.minWidth) {
      const minWidth = this.parsePixelValue(styles.minWidth);
      if (minWidth !== null) {
        frame.minWidth = minWidth;
      }
    }

    if (styles.maxWidth) {
      const maxWidth = this.parsePixelValue(styles.maxWidth);
      if (maxWidth !== null) {
        frame.maxWidth = maxWidth;
      }
    }

    if (styles.minHeight) {
      const minHeight = this.parsePixelValue(styles.minHeight);
      if (minHeight !== null) {
        frame.minHeight = minHeight;
      }
    }

    if (styles.maxHeight) {
      const maxHeight = this.parsePixelValue(styles.maxHeight);
      if (maxHeight !== null) {
        frame.maxHeight = maxHeight;
      }
    }
  }

  /**
   * Parses a pixel value from a CSS string.
   *
   * @param value - CSS value string
   * @returns Pixel value or null
   */
  private parsePixelValue(value: string | undefined): number | null {
    if (!value) return null;

    const resolved = this.styleExtractor.resolveValue(value);
    if (typeof resolved === 'number') {
      return resolved;
    }

    const num = parseFloat(value);
    return isNaN(num) ? null : num;
  }

  /**
   * Gets the count of Auto Layout frames created.
   *
   * @returns Auto Layout frame count
   */
  getAutoLayoutCount(): number {
    return this.autoLayoutCount;
  }
}
