/**
 * HTML to Figma Importer - Node Factory
 *
 * Creates Figma nodes from parsed HTML elements. Maps HTML elements
 * to appropriate Figma node types and establishes the node hierarchy.
 *
 * @module core/nodes
 */

import type { ParsedNode, ConversionOptions } from '../types';
import { Logger } from '../utils/logger';

/**
 * Progress callback type for reporting node creation progress.
 */
export type NodeProgressCallback = (progress: number) => void;

/**
 * Mapping of HTML elements to Figma node creation strategies.
 */
type NodeCreationStrategy = 'frame' | 'text' | 'rectangle' | 'image';

/**
 * HTML elements that should be created as text nodes.
 */
const TEXT_ELEMENTS = new Set([
  'p', 'span', 'a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'em', 'b', 'i', 'u', 'small', 'code', 'pre',
  'label', 'blockquote', 'q', 'cite', 'abbr', 'mark'
]);

/**
 * HTML elements that should be created as image placeholders.
 */
const IMAGE_ELEMENTS = new Set(['img', 'picture', 'svg']);

/**
 * NodeFactory class for creating Figma nodes from parsed HTML.
 *
 * Handles the mapping of HTML elements to Figma node types and
 * creates the appropriate node hierarchy.
 *
 * @example
 * const factory = new NodeFactory(logger, options);
 * const rootNode = await factory.createNodes(parsedTree, (progress) => {
 *   console.log(`Progress: ${progress * 100}%`);
 * });
 */
export class NodeFactory {
  /** Logger instance for progress and error reporting */
  private logger: Logger;

  /** Conversion options */
  private options: ConversionOptions;

  /** Total count of created nodes */
  private nodeCount = 0;

  /** Count of created text nodes */
  private textNodeCount = 0;

  /** Map of parsed nodes to their corresponding Figma nodes */
  private nodeMap: Map<ParsedNode, SceneNode> = new Map();

  /**
   * Creates a new NodeFactory instance.
   *
   * @param logger - Logger instance for reporting
   * @param options - Conversion options
   */
  constructor(logger: Logger, options: ConversionOptions) {
    this.logger = logger;
    this.options = options;
  }

  /**
   * Creates Figma nodes from a parsed HTML tree.
   *
   * @param tree - Root parsed node
   * @param onProgress - Optional progress callback (0-1)
   * @returns Root Figma frame node
   */
  async createNodes(
    tree: ParsedNode,
    onProgress?: NodeProgressCallback
  ): Promise<FrameNode> {
    this.nodeCount = 0;
    this.textNodeCount = 0;
    this.nodeMap.clear();

    // Count total nodes for progress calculation
    const totalNodes = this.countNodes(tree);

    // Create the root frame
    const rootFrame = figma.createFrame();
    rootFrame.name = 'Imported HTML';

    // Process the tree
    await this.processNode(tree, rootFrame, totalNodes, onProgress);

    // Resize root frame to fit content
    this.resizeFrameToFitContent(rootFrame);

    return rootFrame;
  }

  /**
   * Counts the total number of nodes in a tree.
   *
   * @param node - Root node to count from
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
   * Processes a parsed node and creates corresponding Figma nodes.
   *
   * @param parsed - Parsed HTML node
   * @param parent - Parent Figma frame
   * @param totalNodes - Total node count for progress
   * @param onProgress - Progress callback
   */
  private async processNode(
    parsed: ParsedNode,
    parent: FrameNode,
    totalNodes: number,
    onProgress?: NodeProgressCallback
  ): Promise<void> {
    // Skip empty nodes
    if (parsed.tagName === '__empty__') {
      return;
    }

    // Determine the node creation strategy
    const strategy = this.getNodeStrategy(parsed);

    // Create the Figma node
    let figmaNode: SceneNode;

    switch (strategy) {
      case 'text':
        figmaNode = await this.createTextNode(parsed);
        this.textNodeCount++;
        break;

      case 'image':
        figmaNode = this.createImagePlaceholder(parsed);
        break;

      case 'rectangle':
        figmaNode = this.createRectangle(parsed);
        break;

      case 'frame':
      default:
        figmaNode = this.createFrame(parsed);
        break;
    }

    // Set the node name
    figmaNode.name = this.generateNodeName(parsed);

    // Add to parent
    parent.appendChild(figmaNode);

    // Store mapping
    this.nodeMap.set(parsed, figmaNode);
    this.nodeCount++;

    // Report progress
    if (onProgress) {
      onProgress(this.nodeCount / totalNodes);
    }

    // Process children (only for frames)
    if (figmaNode.type === 'FRAME' && parsed.children.length > 0) {
      for (const child of parsed.children) {
        await this.processNode(child, figmaNode, totalNodes, onProgress);
      }
    }
  }

  /**
   * Determines the node creation strategy for a parsed element.
   *
   * @param parsed - Parsed HTML node
   * @returns Node creation strategy
   */
  private getNodeStrategy(parsed: ParsedNode): NodeCreationStrategy {
    // Text elements or elements with text content and no children
    if (parsed.isTextNode && parsed.textContent) {
      return 'text';
    }

    if (TEXT_ELEMENTS.has(parsed.tagName) && parsed.textContent && parsed.children.length === 0) {
      return 'text';
    }

    // Image elements
    if (IMAGE_ELEMENTS.has(parsed.tagName)) {
      return 'image';
    }

    // Elements that are just visual containers (no children, no text)
    if (parsed.children.length === 0 && !parsed.textContent) {
      // Check if it has visual styles that warrant a rectangle
      const hasVisualStyles = parsed.styles.backgroundColor ||
        parsed.styles.border ||
        parsed.styles.borderColor;

      if (hasVisualStyles) {
        return 'rectangle';
      }
    }

    // Default to frame for container elements
    return 'frame';
  }

  /**
   * Creates a Figma frame from a parsed node.
   *
   * @param parsed - Parsed HTML node
   * @returns Frame node
   */
  private createFrame(parsed: ParsedNode): FrameNode {
    const frame = figma.createFrame();

    // Set initial size (will be adjusted by styles/layout later)
    frame.resize(100, 100);

    // Remove default fill
    frame.fills = [];

    // Clip content by default (like CSS overflow: hidden)
    frame.clipsContent = true;

    return frame;
  }

  /**
   * Creates a Figma text node from a parsed node.
   *
   * @param parsed - Parsed HTML node
   * @returns Text node
   */
  private async createTextNode(parsed: ParsedNode): Promise<TextNode> {
    const text = figma.createText();

    // Load the default font
    try {
      await figma.loadFontAsync({ family: this.options.defaultFont, style: 'Regular' });
    } catch {
      // Fallback to Inter if default font fails
      try {
        await figma.loadFontAsync({ family: 'Inter', style: 'Regular' });
      } catch (error) {
        this.logger.warning(`Failed to load fonts, using system default`, 'creating-nodes');
      }
    }

    // Set text content
    text.characters = parsed.textContent || '';

    // Auto-resize for now (layout will adjust)
    text.textAutoResize = 'WIDTH_AND_HEIGHT';

    return text;
  }

  /**
   * Creates a Figma rectangle as an image placeholder.
   *
   * @param parsed - Parsed HTML node
   * @returns Rectangle node styled as image placeholder
   */
  private createImagePlaceholder(parsed: ParsedNode): RectangleNode {
    const rect = figma.createRectangle();

    // Get dimensions from attributes or styles
    const width = this.parseSize(
      parsed.attributes.width || parsed.styles.width || '200'
    );
    const height = this.parseSize(
      parsed.attributes.height || parsed.styles.height || '150'
    );

    rect.resize(width, height);

    // Style as image placeholder
    rect.fills = [{
      type: 'SOLID',
      color: { r: 0.9, g: 0.9, b: 0.9 }
    }];

    // Add a subtle border
    rect.strokes = [{
      type: 'SOLID',
      color: { r: 0.8, g: 0.8, b: 0.8 }
    }];
    rect.strokeWeight = 1;

    // Log the image source for reference
    const src = parsed.attributes.src;
    if (src) {
      this.logger.info(`Image placeholder created for: ${src.substring(0, 50)}...`, 'creating-nodes');
    }

    return rect;
  }

  /**
   * Creates a simple rectangle node.
   *
   * @param parsed - Parsed HTML node
   * @returns Rectangle node
   */
  private createRectangle(parsed: ParsedNode): RectangleNode {
    const rect = figma.createRectangle();

    // Set initial size
    const width = this.parseSize(parsed.styles.width || '100');
    const height = this.parseSize(parsed.styles.height || '100');

    rect.resize(width, height);

    // Remove default fill (will be set by style applicator)
    rect.fills = [];

    return rect;
  }

  /**
   * Generates a descriptive name for a Figma node.
   *
   * @param parsed - Parsed HTML node
   * @returns Node name string
   */
  private generateNodeName(parsed: ParsedNode): string {
    const parts: string[] = [parsed.tagName];

    // Add ID if present
    if (parsed.id) {
      parts.push(`#${parsed.id}`);
    }

    // Add first class if present
    if (parsed.classNames.length > 0) {
      parts.push(`.${parsed.classNames[0]}`);
      if (parsed.classNames.length > 1) {
        parts.push(`+${parsed.classNames.length - 1}`);
      }
    }

    return parts.join('');
  }

  /**
   * Parses a size value to pixels.
   *
   * @param value - Size value string (e.g., "100px", "50%", "10em")
   * @returns Size in pixels
   */
  private parseSize(value: string): number {
    if (!value) return 100;

    const num = parseFloat(value);
    if (isNaN(num)) return 100;

    // Handle different units
    if (value.endsWith('px')) {
      return num;
    }
    if (value.endsWith('em') || value.endsWith('rem')) {
      return num * 16; // Assume base font size of 16px
    }
    if (value.endsWith('%')) {
      return num; // Will be handled by layout engine
    }

    return num;
  }

  /**
   * Resizes a frame to fit its content.
   *
   * @param frame - Frame to resize
   */
  private resizeFrameToFitContent(frame: FrameNode): void {
    if (frame.children.length === 0) {
      return;
    }

    // Calculate bounds of all children
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const child of frame.children) {
      minX = Math.min(minX, child.x);
      minY = Math.min(minY, child.y);
      maxX = Math.max(maxX, child.x + child.width);
      maxY = Math.max(maxY, child.y + child.height);
    }

    // Add some padding
    const padding = 20;
    const width = maxX - minX + padding * 2;
    const height = maxY - minY + padding * 2;

    // Reposition children
    for (const child of frame.children) {
      child.x = child.x - minX + padding;
      child.y = child.y - minY + padding;
    }

    // Resize frame
    frame.resize(Math.max(100, width), Math.max(100, height));
  }

  /**
   * Gets the total count of nodes created.
   *
   * @returns Node count
   */
  getNodeCount(): number {
    return this.nodeCount;
  }

  /**
   * Gets the count of text nodes created.
   *
   * @returns Text node count
   */
  getTextNodeCount(): number {
    return this.textNodeCount;
  }

  /**
   * Gets the node map for looking up Figma nodes by parsed node.
   *
   * @returns Node map
   */
  getNodeMap(): Map<ParsedNode, SceneNode> {
    return this.nodeMap;
  }
}
