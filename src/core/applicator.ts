/**
 * HTML to Figma Importer - Style Applicator
 *
 * Applies extracted CSS styles to Figma nodes. Handles color parsing,
 * typography mapping, dimension application, transforms, filters, and effects.
 *
 * @module core/applicator
 */

import type { ParsedNode, ParsedStyles, ConversionOptions } from '../types';
import { Logger } from '../utils/logger';
import { parseColor, createSolidPaint } from '../utils/colors';
import { StyleExtractor } from './styles';
import { applyFlexItemProperties } from '../utils/layout';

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
 * Blend mode mapping from CSS to Figma.
 */
const BLEND_MODE_MAP: Record<string, BlendMode> = {
  'normal': 'NORMAL',
  'multiply': 'MULTIPLY',
  'screen': 'SCREEN',
  'overlay': 'OVERLAY',
  'darken': 'DARKEN',
  'lighten': 'LIGHTEN',
  'color-dodge': 'COLOR_DODGE',
  'color-burn': 'COLOR_BURN',
  'hard-light': 'HARD_LIGHT',
  'soft-light': 'SOFT_LIGHT',
  'difference': 'DIFFERENCE',
  'exclusion': 'EXCLUSION',
  'hue': 'HUE',
  'saturation': 'SATURATION',
  'color': 'COLOR',
  'luminosity': 'LUMINOSITY'
};

/**
 * Batch configuration for processing.
 */
const BATCH_SIZE = 50;

/**
 * StyleApplicator class for applying CSS styles to Figma nodes.
 *
 * Handles the conversion of CSS property values to Figma-compatible
 * formats and applies them to the appropriate node properties.
 * Now with support for:
 * - Transforms (rotation, scale)
 * - Filters (blur)
 * - Multiple shadows
 * - Blend modes
 * - Gradients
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
   * Applies styles to all nodes using a pre-built node map.
   *
   * @param nodeMap - Map of parsed nodes to Figma nodes from NodeFactory
   * @param onProgress - Optional progress callback (0-1)
   */
  async applyStylesWithMap(
    nodeMap: Map<ParsedNode, SceneNode>,
    onProgress?: StyleProgressCallback
  ): Promise<void> {
    const entries = Array.from(nodeMap.entries());
    const totalNodes = entries.length;
    let processedNodes = 0;

    console.log(`🎨 Applying styles to ${totalNodes} nodes`);

    // Process in batches for better performance
    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
      const batch = entries.slice(i, i + BATCH_SIZE);

      for (const [parsed, figmaNode] of batch) {
        await this.applyNodeStyles(figmaNode, parsed);
        processedNodes++;
      }

      if (onProgress) {
        onProgress(processedNodes / totalNodes);
      }
    }

    console.log(`✓ Applied styles to ${processedNodes} nodes`);
  }

  /**
   * Applies styles to all nodes in the tree with batch processing.
   * @deprecated Use applyStylesWithMap instead for better accuracy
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
    // Create a mapping of parsed nodes to Figma nodes
    const nodeMap = this.buildNodeMap(rootNode, parsedTree);
    const entries = Array.from(nodeMap.entries());
    const totalNodes = entries.length;
    let processedNodes = 0;

    // Process in batches for better performance
    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
      const batch = entries.slice(i, i + BATCH_SIZE);

      for (const [parsed, figmaNode] of batch) {
        await this.applyNodeStyles(figmaNode, parsed);
        processedNodes++;
      }

      if (onProgress) {
        onProgress(processedNodes / totalNodes);
      }
    }
  }

  /**
   * Builds a map of parsed nodes to their corresponding Figma nodes.
   * Uses iterative approach to avoid stack overflow on deep trees.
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
    const stack: Array<{ fNode: SceneNode; pNode: ParsedNode }> = [
      { fNode: figmaNode, pNode: parsedNode }
    ];

    while (stack.length > 0) {
      const { fNode, pNode } = stack.pop()!;
      map.set(pNode, fNode);

      if ('children' in fNode && fNode.children && pNode.children) {
        const fChildren = fNode.children;
        const pChildren = pNode.children;

        // Add children to stack in reverse order for correct processing
        for (let i = Math.min(fChildren.length, pChildren.length) - 1; i >= 0; i--) {
          stack.push({ fNode: fChildren[i], pNode: pChildren[i] });
        }
      }
    }

    return map;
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

    // Debug logging for elements with styles
    const hasStyles = Object.keys(styles).length > 0;
    if (hasStyles) {
      console.log(`  🎨 Applying styles to ${figmaNode.name}:`, {
        width: styles.width,
        height: styles.height,
        backgroundColor: styles.backgroundColor,
        fontSize: styles.fontSize,
        color: styles.color
      });
    }

    try {
      // Apply dimension styles
      this.applyDimensions(figmaNode, styles);

      // Apply position (x, y coordinates)
      this.applyPosition(figmaNode, styles);

      // Apply fill (background color/gradient)
      this.applyFill(figmaNode, styles);

      // Apply stroke (border)
      this.applyStroke(figmaNode, styles);

      // Apply border radius
      this.applyBorderRadius(figmaNode, styles);

      // Apply opacity
      this.applyOpacity(figmaNode, styles);

      // Apply blend mode
      this.applyBlendMode(figmaNode, styles);

      // Apply transforms (rotation, etc.)
      this.applyTransforms(figmaNode, styles);

      // Apply text-specific styles
      if (figmaNode.type === 'TEXT') {
        await this.applyTextStyles(figmaNode, styles);
      }

      // Apply effects (shadows, blur)
      this.applyEffects(figmaNode, styles);

      // Apply flex item properties (layoutGrow, layoutAlign)
      applyFlexItemProperties(figmaNode, styles);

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

    // Handle aspect ratio
    if (styles.aspectRatio && width !== null && height === null) {
      const ratio = this.parseAspectRatio(styles.aspectRatio);
      if (ratio) {
        node.resize(width, width / ratio);
        return;
      }
    }

    if (width !== null && height !== null) {
      node.resize(Math.max(1, width), Math.max(1, height));
    } else if (width !== null) {
      node.resize(Math.max(1, width), node.height);
    } else if (height !== null) {
      node.resize(node.width, Math.max(1, height));
    }
  }

  /**
   * Applies position styles (x, y coordinates) to a node.
   * Only applies to nodes that are not in an Auto Layout container.
   *
   * @param node - Figma node
   * @param styles - Parsed styles
   */
  private applyPosition(node: SceneNode, styles: ParsedStyles): void {
    if (!('x' in node) || !('y' in node)) return;

    // Skip positioning if parent is using Auto Layout
    if (node.parent && 'layoutMode' in node.parent && node.parent.layoutMode !== 'NONE') {
      return;
    }

    // Apply absolute/relative positioning
    const left = this.parsePixelValue(styles.left);
    const top = this.parsePixelValue(styles.top);

    if (left !== null) {
      node.x = left;
    }

    if (top !== null) {
      node.y = top;
    }
  }

  /**
   * Parses CSS aspect-ratio value.
   *
   * @param value - CSS aspect-ratio value (e.g., "16/9", "1.5")
   * @returns Aspect ratio as number or null
   */
  private parseAspectRatio(value: string): number | null {
    if (!value || value === 'auto') return null;

    // Handle fraction format (16/9)
    if (value.includes('/')) {
      const [w, h] = value.split('/').map(v => parseFloat(v.trim()));
      if (!isNaN(w) && !isNaN(h) && h !== 0) {
        return w / h;
      }
    }

    // Handle decimal format
    const num = parseFloat(value);
    return isNaN(num) ? null : num;
  }

  /**
   * Applies fill (background) styles to a node.
   * Supports solid colors and linear gradients.
   *
   * @param node - Figma node
   * @param styles - Parsed styles
   */
  private applyFill(node: SceneNode, styles: ParsedStyles): void {
    if (!('fills' in node)) return;

    // Check for gradient first
    const bgImage = styles.backgroundImage || styles.background;
    if (bgImage && bgImage.includes('gradient')) {
      const gradient = this.parseGradient(bgImage);
      if (gradient) {
        node.fills = [gradient];
        return;
      }
    }

    // Solid background color
    const bgColor = styles.backgroundColor;
    if (bgColor) {
      const paint = createSolidPaint(bgColor);
      if (paint) {
        node.fills = [paint];
      }
    }
  }

  /**
   * Parses a CSS gradient into a Figma gradient paint.
   *
   * @param gradient - CSS gradient string
   * @returns Figma GradientPaint or null
   */
  private parseGradient(gradient: string): GradientPaint | null {
    // Match linear-gradient(direction, color1, color2, ...)
    const linearMatch = gradient.match(/linear-gradient\s*\(\s*([^,]+)\s*,\s*(.+)\s*\)/i);
    if (!linearMatch) return null;

    const direction = linearMatch[1].trim();
    const colorStops = linearMatch[2].split(',').map(s => s.trim());

    // Parse direction to angle
    let angle = 180; // Default: to bottom
    if (direction.includes('deg')) {
      angle = parseFloat(direction) || 180;
    } else if (direction.includes('to')) {
      if (direction.includes('right')) angle = 90;
      else if (direction.includes('left')) angle = 270;
      else if (direction.includes('top')) angle = 0;
      else if (direction.includes('bottom')) angle = 180;
    }

    // Convert angle to transform matrix
    const radians = (angle - 90) * (Math.PI / 180);
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);

    // Parse color stops
    const stops: ColorStop[] = [];
    for (let i = 0; i < colorStops.length; i++) {
      const stopStr = colorStops[i].trim();
      // Try to extract color and position
      const parts = stopStr.split(/\s+/);
      const colorStr = parts[0];
      const position = parts[1] ? parseFloat(parts[1]) / 100 : i / (colorStops.length - 1);

      const color = parseColor(colorStr);
      if (color) {
        stops.push({
          position: Math.max(0, Math.min(1, position)),
          color: { r: color.r, g: color.g, b: color.b, a: color.a }
        });
      }
    }

    if (stops.length < 2) return null;

    return {
      type: 'GRADIENT_LINEAR',
      gradientTransform: [
        [cos, sin, 0.5 - cos * 0.5 - sin * 0.5],
        [-sin, cos, 0.5 + sin * 0.5 - cos * 0.5]
      ],
      gradientStops: stops
    };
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
    if (styles.border && styles.border !== 'none') {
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

    // Handle dashed/dotted borders
    if (styles.borderStyle === 'dashed') {
      node.dashPattern = [8, 8];
    } else if (styles.borderStyle === 'dotted') {
      node.dashPattern = [2, 2];
    }
  }

  /**
   * Applies border radius to a node.
   *
   * @param node - Figma node
   * @param styles - Parsed styles
   */
  private applyBorderRadius(node: SceneNode, styles: ParsedStyles): void {
    if (node.type !== 'FRAME' && node.type !== 'RECTANGLE' && node.type !== 'COMPONENT' && node.type !== 'INSTANCE') {
      return;
    }

    if (styles.borderRadius) {
      const radii = this.styleExtractor.parseBorderRadiusShorthand(styles.borderRadius);

      const tl = this.parsePixelValue(radii.topLeft) || 0;
      const tr = this.parsePixelValue(radii.topRight) || 0;
      const br = this.parsePixelValue(radii.bottomRight) || 0;
      const bl = this.parsePixelValue(radii.bottomLeft) || 0;

      node.topLeftRadius = tl;
      node.topRightRadius = tr;
      node.bottomRightRadius = br;
      node.bottomLeftRadius = bl;
      return;
    }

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
   * Applies blend mode to a node.
   *
   * @param node - Figma node
   * @param styles - Parsed styles
   */
  private applyBlendMode(node: SceneNode, styles: ParsedStyles): void {
    if (!('blendMode' in node)) return;

    if (styles.mixBlendMode) {
      const blendMode = BLEND_MODE_MAP[styles.mixBlendMode];
      if (blendMode) {
        node.blendMode = blendMode;
      }
    }
  }

  /**
   * Applies CSS transforms to a node.
   *
   * @param node - Figma node
   * @param styles - Parsed styles
   */
  private applyTransforms(node: SceneNode, styles: ParsedStyles): void {
    if (!('rotation' in node)) return;

    // Handle individual transform properties (CSS new syntax)
    if (styles.rotate) {
      const rotation = this.parseRotation(styles.rotate);
      if (rotation !== null) {
        node.rotation = rotation;
      }
    }

    // Handle transform property
    if (styles.transform && styles.transform !== 'none') {
      this.parseAndApplyTransform(node, styles.transform);
    }
  }

  /**
   * Parses CSS rotation value.
   *
   * @param value - CSS rotation (e.g., "45deg", "0.5turn")
   * @returns Rotation in degrees or null
   */
  private parseRotation(value: string): number | null {
    if (!value) return null;

    if (value.endsWith('deg')) {
      return parseFloat(value);
    }
    if (value.endsWith('turn')) {
      return parseFloat(value) * 360;
    }
    if (value.endsWith('rad')) {
      return parseFloat(value) * (180 / Math.PI);
    }

    return null;
  }

  /**
   * Parses and applies CSS transform property.
   *
   * @param node - Figma node
   * @param transform - CSS transform string
   */
  private parseAndApplyTransform(node: SceneNode, transform: string): void {
    // Parse rotate
    const rotateMatch = transform.match(/rotate\s*\(\s*(-?[\d.]+)(deg|turn|rad)?\s*\)/i);
    if (rotateMatch && 'rotation' in node) {
      let rotation = parseFloat(rotateMatch[1]);
      const unit = rotateMatch[2] || 'deg';

      if (unit === 'turn') rotation *= 360;
      else if (unit === 'rad') rotation *= 180 / Math.PI;

      node.rotation = rotation;
    }

    // Parse scale (limited support - Figma doesn't have scale property)
    // We can approximate by resizing
    const scaleMatch = transform.match(/scale\s*\(\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (scaleMatch && 'resize' in node) {
      const scaleX = parseFloat(scaleMatch[1]);
      const scaleY = scaleMatch[2] ? parseFloat(scaleMatch[2]) : scaleX;

      if (!isNaN(scaleX) && !isNaN(scaleY)) {
        // Only apply if significantly different from 1
        if (Math.abs(scaleX - 1) > 0.01 || Math.abs(scaleY - 1) > 0.01) {
          const newWidth = node.width * scaleX;
          const newHeight = node.height * scaleY;
          node.resize(Math.max(1, newWidth), Math.max(1, newHeight));
        }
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

    // Try to load the font with requested style
    let fontLoaded = await this.loadFont(fontFamily, figmaStyle);

    if (fontLoaded) {
      node.fontName = { family: fontFamily, style: figmaStyle };
    } else {
      // Try Regular as fallback for the same family
      fontLoaded = await this.loadFont(fontFamily, 'Regular');
      if (fontLoaded) {
        node.fontName = { family: fontFamily, style: 'Regular' };
        console.log(`  ⚠️ Font style "${figmaStyle}" not available for ${fontFamily}, using Regular`);
      } else {
        // Try default font with Regular style
        fontLoaded = await this.loadFont(this.options.defaultFont, 'Regular');
        if (fontLoaded) {
          node.fontName = { family: this.options.defaultFont, style: 'Regular' };
          this.logger.warning(
            `Font "${fontFamily}" not available, using ${this.options.defaultFont}`,
            'applying-styles'
          );
        }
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
    if (styles.textDecoration || styles.textDecorationLine) {
      const decoration = TEXT_DECORATION_MAP[styles.textDecoration || styles.textDecorationLine || ''];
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
   * Applies effects (shadows, blur) to a node.
   *
   * @param node - Figma node
   * @param styles - Parsed styles
   */
  private applyEffects(node: SceneNode, styles: ParsedStyles): void {
    if (!('effects' in node)) return;

    const effects: Effect[] = [];

    // Parse box-shadow (can have multiple)
    if (styles.boxShadow && styles.boxShadow !== 'none') {
      const shadows = this.parseBoxShadows(styles.boxShadow);
      effects.push(...shadows);
    }

    // Parse text-shadow for text nodes
    if (node.type === 'TEXT' && styles.textShadow && styles.textShadow !== 'none') {
      const shadow = this.parseTextShadow(styles.textShadow);
      if (shadow) {
        effects.push(shadow);
      }
    }

    // Parse filter for blur
    if (styles.filter && styles.filter !== 'none') {
      const blur = this.parseBlurFilter(styles.filter);
      if (blur) {
        effects.push(blur);
      }
    }

    // Parse backdrop-filter for background blur
    if (styles.backdropFilter && styles.backdropFilter !== 'none') {
      const blur = this.parseBackdropBlur(styles.backdropFilter);
      if (blur) {
        effects.push(blur);
      }
    }

    if (effects.length > 0) {
      node.effects = effects;
    }
  }

  /**
   * Parses multiple CSS box-shadow values.
   *
   * @param boxShadow - CSS box-shadow string
   * @returns Array of Figma shadow effects
   */
  private parseBoxShadows(boxShadow: string): Array<DropShadowEffect | InnerShadowEffect> {
    const shadows: Array<DropShadowEffect | InnerShadowEffect> = [];

    // Split multiple shadows (careful with commas in rgba)
    const shadowParts = this.splitShadows(boxShadow);

    for (const part of shadowParts) {
      const shadow = this.parseBoxShadow(part.trim());
      if (shadow) {
        shadows.push(shadow);
      }
    }

    return shadows;
  }

  /**
   * Splits multiple shadow declarations.
   *
   * @param shadows - Combined shadow string
   * @returns Array of individual shadow strings
   */
  private splitShadows(shadows: string): string[] {
    const result: string[] = [];
    let current = '';
    let parenDepth = 0;

    for (const char of shadows) {
      if (char === '(') parenDepth++;
      else if (char === ')') parenDepth--;

      if (char === ',' && parenDepth === 0) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }

    if (current.trim()) {
      result.push(current.trim());
    }

    return result;
  }

  /**
   * Parses a single CSS box-shadow value.
   *
   * @param boxShadow - CSS box-shadow string
   * @returns Figma shadow effect or null
   */
  private parseBoxShadow(boxShadow: string): DropShadowEffect | InnerShadowEffect | null {
    const isInset = boxShadow.includes('inset');
    const cleanShadow = boxShadow.replace('inset', '').trim();

    // Match: offset-x offset-y blur? spread? color
    const match = cleanShadow.match(
      /(-?[\d.]+(?:px)?)\s+(-?[\d.]+(?:px)?)\s*(\d+(?:\.\d+)?(?:px)?)?\s*(\d+(?:\.\d+)?(?:px)?)?\s*(.*)/
    );

    if (!match) return null;

    const offsetX = parseFloat(match[1]) || 0;
    const offsetY = parseFloat(match[2]) || 0;
    const blur = parseFloat(match[3]) || 0;
    const spread = parseFloat(match[4]) || 0;
    const colorStr = match[5]?.trim() || 'rgba(0,0,0,0.25)';
    const color = parseColor(colorStr);

    if (!color) return null;

    const baseEffect = {
      color: { r: color.r, g: color.g, b: color.b, a: color.a },
      offset: { x: offsetX, y: offsetY },
      radius: blur,
      spread: spread,
      visible: true,
      blendMode: 'NORMAL' as BlendMode
    };

    if (isInset) {
      return { type: 'INNER_SHADOW', ...baseEffect };
    } else {
      return { type: 'DROP_SHADOW', ...baseEffect };
    }
  }

  /**
   * Parses CSS text-shadow value.
   *
   * @param textShadow - CSS text-shadow string
   * @returns Figma shadow effect or null
   */
  private parseTextShadow(textShadow: string): DropShadowEffect | null {
    // text-shadow: offset-x offset-y blur color
    const match = textShadow.match(
      /(-?[\d.]+(?:px)?)\s+(-?[\d.]+(?:px)?)\s*(\d+(?:\.\d+)?(?:px)?)?\s*(.*)/
    );

    if (!match) return null;

    const offsetX = parseFloat(match[1]) || 0;
    const offsetY = parseFloat(match[2]) || 0;
    const blur = parseFloat(match[3]) || 0;
    const colorStr = match[4]?.trim() || 'rgba(0,0,0,0.5)';
    const color = parseColor(colorStr);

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

  /**
   * Parses CSS filter blur.
   *
   * @param filter - CSS filter string
   * @returns Figma blur effect or null
   */
  private parseBlurFilter(filter: string): Effect | null {
    const blurMatch = filter.match(/blur\s*\(\s*([\d.]+)(?:px)?\s*\)/i);
    if (!blurMatch) return null;

    const radius = parseFloat(blurMatch[1]);
    if (isNaN(radius)) return null;

    return {
      type: 'LAYER_BLUR',
      radius: radius,
      visible: true
    } as Effect;
  }

  /**
   * Parses CSS backdrop-filter blur.
   *
   * @param filter - CSS backdrop-filter string
   * @returns Figma background blur effect or null
   */
  private parseBackdropBlur(filter: string): Effect | null {
    const blurMatch = filter.match(/blur\s*\(\s*([\d.]+)(?:px)?\s*\)/i);
    if (!blurMatch) return null;

    const radius = parseFloat(blurMatch[1]);
    if (isNaN(radius)) return null;

    return {
      type: 'BACKGROUND_BLUR',
      radius: radius,
      visible: true
    } as Effect;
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
      return fontSize * 1.2;
    }

    const num = parseFloat(lineHeight);
    if (!isNaN(num) && !lineHeight.includes('px') && !lineHeight.includes('em') && !lineHeight.includes('%')) {
      return fontSize * num;
    }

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
}
