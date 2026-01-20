/**
 * HTML to Figma Importer - Style Applicator
 *
 * Applies extracted CSS styles to Figma nodes. Handles color parsing,
 * typography mapping, dimension application, and effect creation.
 *
 * @module core/applicator
 */

import type { ParsedNode, ParsedStyles, ConversionOptions } from '../types';
import { Logger } from '../utils/logger';
import { parseColor, createSolidPaint } from '../utils/colors';
import { StyleExtractor } from './styles';

/**
 * Progress callback type for reporting style application progress.
 */
export type StyleProgressCallback = (progress: number) => void;

/**
 * Font weight mapping from CSS values to Figma font styles.
 */
const FONT_WEIGHT_MAP: Record<string, string> = {
  '100': 'Thin',
  '200': 'ExtraLight',
  '300': 'Light',
  '400': 'Regular',
  '500': 'Medium',
  '600': 'SemiBold',
  '700': 'Bold',
  '800': 'ExtraBold',
  '900': 'Black',
  'normal': 'Regular',
  'bold': 'Bold',
  'lighter': 'Light',
  'bolder': 'Bold'
};

/**
 * Text alignment mapping from CSS to Figma.
 */
const TEXT_ALIGN_MAP: Record<string, TextNode['textAlignHorizontal']> = {
  'left': 'LEFT',
  'center': 'CENTER',
  'right': 'RIGHT',
  'justify': 'JUSTIFIED'
};

/**
 * Text decoration mapping from CSS to Figma.
 */
const TEXT_DECORATION_MAP: Record<string, TextDecoration> = {
  'underline': 'UNDERLINE',
  'line-through': 'STRIKETHROUGH',
  'none': 'NONE'
};

/**
 * StyleApplicator class for applying CSS styles to Figma nodes.
 *
 * Handles the conversion of CSS property values to Figma-compatible
 * formats and applies them to the appropriate node properties.
 *
 * @example
 * const applicator = new StyleApplicator(logger, options);
 * await applicator.applyStyles(rootNode, parsedTree, (progress) => {
 *   console.log(`Progress: ${progress * 100}%`);
 * });
 */
export class StyleApplicator {
  /** Logger instance for progress and error reporting */
  private logger: Logger;

  /** Conversion options */
  private options: ConversionOptions;

  /** Style extractor for parsing helper methods */
  private styleExtractor: StyleExtractor;

  /** Set of loaded fonts to avoid duplicate loading */
  private loadedFonts: Set<string> = new Set();

  /**
   * Creates a new StyleApplicator instance.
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
   * Applies styles to all nodes in the tree.
   *
   * @param rootNode - Root Figma node
   * @param parsedTree - Root parsed node
   * @param onProgress - Optional progress callback (0-1)
   */
  async applyStyles(
    rootNode: SceneNode,
    parsedTree: ParsedNode,
    onProgress?: StyleProgressCallback
  ): Promise<void> {
    // Count total nodes for progress
    const totalNodes = this.countNodes(parsedTree);
    let processedNodes = 0;

    // Create a mapping of parsed nodes to Figma nodes
    const nodeMap = this.buildNodeMap(rootNode, parsedTree);

    // Apply styles to each node
    for (const [parsed, figmaNode] of nodeMap.entries()) {
      await this.applyNodeStyles(figmaNode, parsed);

      processedNodes++;
      if (onProgress) {
        onProgress(processedNodes / totalNodes);
      }
    }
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

        // Match children by index (assumes same structure)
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
   * Applies styles to a single Figma node.
   *
   * @param figmaNode - Figma node to style
   * @param parsed - Parsed HTML node with styles
   */
  private async applyNodeStyles(
    figmaNode: SceneNode,
    parsed: ParsedNode
  ): Promise<void> {
    const styles = parsed.styles;

    try {
      // Apply dimension styles
      this.applyDimensions(figmaNode, styles);

      // Apply fill (background color)
      this.applyFill(figmaNode, styles);

      // Apply stroke (border)
      this.applyStroke(figmaNode, styles);

      // Apply border radius
      this.applyBorderRadius(figmaNode, styles);

      // Apply opacity
      this.applyOpacity(figmaNode, styles);

      // Apply text-specific styles
      if (figmaNode.type === 'TEXT') {
        await this.applyTextStyles(figmaNode, styles);
      }

      // Apply effects (shadows)
      this.applyEffects(figmaNode, styles);

    } catch (error) {
      this.logger.warning(
        `Failed to apply some styles to ${parsed.tagName}`,
        'applying-styles',
        error instanceof Error ? error.message : 'Unknown error'
      );
    }
  }

  /**
   * Applies dimension styles (width, height) to a node.
   *
   * @param node - Figma node
   * @param styles - Parsed styles
   */
  private applyDimensions(node: SceneNode, styles: ParsedStyles): void {
    if (!('resize' in node)) return;

    const width = this.parsePixelValue(styles.width);
    const height = this.parsePixelValue(styles.height);

    if (width !== null && height !== null) {
      node.resize(width, height);
    } else if (width !== null) {
      node.resize(width, node.height);
    } else if (height !== null) {
      node.resize(node.width, height);
    }
  }

  /**
   * Applies fill (background) styles to a node.
   *
   * @param node - Figma node
   * @param styles - Parsed styles
   */
  private applyFill(node: SceneNode, styles: ParsedStyles): void {
    if (!('fills' in node)) return;

    const bgColor = styles.backgroundColor;
    if (bgColor) {
      const paint = createSolidPaint(bgColor);
      if (paint) {
        node.fills = [paint];
      }
    }
  }

  /**
   * Applies stroke (border) styles to a node.
   *
   * @param node - Figma node
   * @param styles - Parsed styles
   */
  private applyStroke(node: SceneNode, styles: ParsedStyles): void {
    if (!('strokes' in node)) return;

    // Handle shorthand border
    if (styles.border) {
      const { width, color } = this.styleExtractor.parseBorderShorthand(styles.border);
      const paint = createSolidPaint(color);

      if (paint) {
        node.strokes = [paint];
        node.strokeWeight = this.parsePixelValue(width) || 1;
      }
      return;
    }

    // Handle individual border properties
    const borderColor = styles.borderColor;
    const borderWidth = styles.borderWidth;

    if (borderColor) {
      const paint = createSolidPaint(borderColor);
      if (paint) {
        node.strokes = [paint];
      }
    }

    if (borderWidth) {
      const width = this.parsePixelValue(borderWidth);
      if (width !== null) {
        node.strokeWeight = width;
      }
    }
  }

  /**
   * Applies border radius to a node.
   *
   * @param node - Figma node
   * @param styles - Parsed styles
   */
  private applyBorderRadius(node: SceneNode, styles: ParsedStyles): void {
    // Only apply to nodes that support corner radius
    if (node.type !== 'FRAME' && node.type !== 'RECTANGLE' && node.type !== 'COMPONENT' && node.type !== 'INSTANCE') {
      return;
    }

    // Handle shorthand
    if (styles.borderRadius) {
      const radii = this.styleExtractor.parseBorderRadiusShorthand(styles.borderRadius);

      const tl = this.parsePixelValue(radii.topLeft) || 0;
      const tr = this.parsePixelValue(radii.topRight) || 0;
      const br = this.parsePixelValue(radii.bottomRight) || 0;
      const bl = this.parsePixelValue(radii.bottomLeft) || 0;

      // Always use individual corner radii for consistency
      node.topLeftRadius = tl;
      node.topRightRadius = tr;
      node.bottomRightRadius = br;
      node.bottomLeftRadius = bl;
      return;
    }

    // Handle individual corner properties
    if (styles.borderTopLeftRadius) {
      node.topLeftRadius = this.parsePixelValue(styles.borderTopLeftRadius) || 0;
    }
    if (styles.borderTopRightRadius) {
      node.topRightRadius = this.parsePixelValue(styles.borderTopRightRadius) || 0;
    }
    if (styles.borderBottomRightRadius) {
      node.bottomRightRadius = this.parsePixelValue(styles.borderBottomRightRadius) || 0;
    }
    if (styles.borderBottomLeftRadius) {
      node.bottomLeftRadius = this.parsePixelValue(styles.borderBottomLeftRadius) || 0;
    }
  }

  /**
   * Applies opacity to a node.
   *
   * @param node - Figma node
   * @param styles - Parsed styles
   */
  private applyOpacity(node: SceneNode, styles: ParsedStyles): void {
    if (!('opacity' in node)) return;

    if (styles.opacity) {
      const opacity = parseFloat(styles.opacity);
      if (!isNaN(opacity)) {
        node.opacity = Math.max(0, Math.min(1, opacity));
      }
    }
  }

  /**
   * Applies text-specific styles to a text node.
   *
   * @param node - Figma text node
   * @param styles - Parsed styles
   */
  private async applyTextStyles(node: TextNode, styles: ParsedStyles): Promise<void> {
    // Determine font family and weight
    const fontFamily = this.parseFontFamily(styles.fontFamily);
    const fontWeight = styles.fontWeight || '400';
    const fontStyle = styles.fontStyle === 'italic' ? 'Italic' : '';

    // Map font weight to Figma style
    let figmaStyle = FONT_WEIGHT_MAP[fontWeight] || 'Regular';
    if (fontStyle) {
      figmaStyle = `${figmaStyle} ${fontStyle}`.trim();
    }

    // Try to load the font
    const fontLoaded = await this.loadFont(fontFamily, figmaStyle);

    if (fontLoaded) {
      node.fontName = { family: fontFamily, style: figmaStyle };
    } else {
      // Try fallback font
      const fallbackLoaded = await this.loadFont(this.options.defaultFont, 'Regular');
      if (fallbackLoaded) {
        node.fontName = { family: this.options.defaultFont, style: 'Regular' };
        this.logger.warning(
          `Font "${fontFamily}" not found, using ${this.options.defaultFont}`,
          'applying-styles'
        );
      }
    }

    // Apply font size
    if (styles.fontSize) {
      const size = this.parsePixelValue(styles.fontSize);
      if (size !== null && size > 0) {
        node.fontSize = size;
      }
    }

    // Apply text color
    if (styles.color) {
      const paint = createSolidPaint(styles.color);
      if (paint) {
        node.fills = [paint];
      }
    }

    // Apply text alignment
    if (styles.textAlign) {
      const alignment = TEXT_ALIGN_MAP[styles.textAlign];
      if (alignment) {
        node.textAlignHorizontal = alignment;
      }
    }

    // Apply text decoration
    if (styles.textDecoration) {
      const decoration = TEXT_DECORATION_MAP[styles.textDecoration];
      if (decoration) {
        node.textDecoration = decoration;
      }
    }

    // Apply line height
    if (styles.lineHeight) {
      const lineHeight = this.parseLineHeight(styles.lineHeight, node.fontSize as number);
      if (lineHeight !== null) {
        node.lineHeight = { value: lineHeight, unit: 'PIXELS' };
      }
    }

    // Apply letter spacing
    if (styles.letterSpacing) {
      const spacing = this.parsePixelValue(styles.letterSpacing);
      if (spacing !== null) {
        node.letterSpacing = { value: spacing, unit: 'PIXELS' };
      }
    }

    // Apply text transform
    if (styles.textTransform) {
      const chars = node.characters;
      switch (styles.textTransform) {
        case 'uppercase':
          node.characters = chars.toUpperCase();
          break;
        case 'lowercase':
          node.characters = chars.toLowerCase();
          break;
        case 'capitalize':
          node.characters = chars.replace(/\b\w/g, c => c.toUpperCase());
          break;
      }
    }
  }

  /**
   * Applies effects (shadows) to a node.
   *
   * @param node - Figma node
   * @param styles - Parsed styles
   */
  private applyEffects(node: SceneNode, styles: ParsedStyles): void {
    if (!('effects' in node)) return;

    if (styles.boxShadow && styles.boxShadow !== 'none') {
      const shadow = this.parseBoxShadow(styles.boxShadow);
      if (shadow) {
        node.effects = [shadow];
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
   * Parses a font family string to get the primary font.
   *
   * @param fontFamily - CSS font-family string
   * @returns Primary font family name
   */
  private parseFontFamily(fontFamily: string | undefined): string {
    if (!fontFamily) return this.options.defaultFont;

    // Split by comma and get first font
    const fonts = fontFamily.split(',').map(f => f.trim().replace(/['"]/g, ''));
    return fonts[0] || this.options.defaultFont;
  }

  /**
   * Parses a line height value.
   *
   * @param lineHeight - CSS line-height string
   * @param fontSize - Current font size in pixels
   * @returns Line height in pixels or null
   */
  private parseLineHeight(lineHeight: string, fontSize: number): number | null {
    if (!lineHeight || lineHeight === 'normal') {
      return fontSize * 1.2; // Default line height
    }

    // Unitless number (multiplier)
    const num = parseFloat(lineHeight);
    if (!isNaN(num) && !lineHeight.includes('px') && !lineHeight.includes('em') && !lineHeight.includes('%')) {
      return fontSize * num;
    }

    // With units
    return this.parsePixelValue(lineHeight);
  }

  /**
   * Loads a font if not already loaded.
   *
   * @param family - Font family name
   * @param style - Font style
   * @returns True if font was loaded successfully
   */
  private async loadFont(family: string, style: string): Promise<boolean> {
    const key = `${family}-${style}`;

    if (this.loadedFonts.has(key)) {
      return true;
    }

    try {
      await figma.loadFontAsync({ family, style });
      this.loadedFonts.add(key);
      return true;
    } catch {
      // Try with just Regular style as fallback
      if (style !== 'Regular') {
        try {
          await figma.loadFontAsync({ family, style: 'Regular' });
          this.loadedFonts.add(`${family}-Regular`);
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }
  }

  /**
   * Parses a CSS box-shadow value into a Figma drop shadow effect.
   *
   * @param boxShadow - CSS box-shadow string
   * @returns Figma DropShadowEffect or null
   */
  private parseBoxShadow(boxShadow: string): DropShadowEffect | null {
    // Simple box-shadow parsing: offset-x offset-y blur spread color
    // Example: "2px 4px 8px rgba(0,0,0,0.2)"
    const match = boxShadow.match(
      /(-?\d+(?:\.\d+)?(?:px)?)\s+(-?\d+(?:\.\d+)?(?:px)?)\s+(\d+(?:\.\d+)?(?:px)?)(?:\s+(\d+(?:\.\d+)?(?:px)?))?\s+(.*)/
    );

    if (!match) return null;

    const offsetX = parseFloat(match[1]) || 0;
    const offsetY = parseFloat(match[2]) || 0;
    const blur = parseFloat(match[3]) || 0;
    const color = parseColor(match[5].trim());

    if (!color) return null;

    return {
      type: 'DROP_SHADOW',
      color: { r: color.r, g: color.g, b: color.b, a: color.a },
      offset: { x: offsetX, y: offsetY },
      radius: blur,
      spread: 0,
      visible: true,
      blendMode: 'NORMAL'
    };
  }
}
