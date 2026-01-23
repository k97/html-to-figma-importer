/**
 * HTML to Figma Importer - Node Factory
 *
 * Creates Figma nodes from parsed HTML elements. Maps HTML elements
 * to appropriate Figma node types and establishes the node hierarchy.
 * Supports image fetching and embedding.
 *
 * @module core/nodes
 */

import type { ParsedNode, ConversionOptions } from '../types';
import { Logger } from '../utils/logger';
import { ImageFetcher, createFigmaImage, applyImageFill } from '../utils/images';
import { convertFlexboxToAutoLayout, applyAutoLayout, shouldUseAutoLayout } from '../utils/layout';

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
 * HTML elements that should be created as image nodes.
 */
const IMAGE_ELEMENTS = new Set(['img', 'picture']);

/**
 * Batch processing configuration for large files.
 */
const BATCH_CONFIG = {
  /** Number of nodes to process before yielding to UI */
  BATCH_SIZE: 50,
  /** Delay between batches in ms (allows UI updates) */
  BATCH_DELAY: 0
};

/**
 * NodeFactory class for creating Figma nodes from parsed HTML.
 *
 * Handles the mapping of HTML elements to Figma node types and
 * creates the appropriate node hierarchy. Supports:
 * - Batch processing for large files
 * - Image fetching and embedding
 * - Progress reporting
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

  /** Image fetcher for loading images */
  private imageFetcher: ImageFetcher;

  /** Total count of created nodes */
  private nodeCount = 0;

  /** Count of created text nodes */
  private textNodeCount = 0;

  /** Count of frames with Auto Layout enabled */
  private autoLayoutFrameCount = 0;

  /** Map of parsed nodes to their corresponding Figma nodes */
  private nodeMap: Map<ParsedNode, SceneNode> = new Map();

  /** Queue of image nodes to process after initial creation */
  private imageQueue: Array<{ node: RectangleNode; parsed: ParsedNode }> = [];

  /** Loaded fonts cache to avoid duplicate loading */
  private loadedFonts: Set<string> = new Set();

  /** Flag to track if conversion was cancelled */
  private cancelled = false;

  /**
   * Creates a new NodeFactory instance.
   *
   * @param logger - Logger instance for reporting
   * @param options - Conversion options
   */
  constructor(logger: Logger, options: ConversionOptions) {
    this.logger = logger;
    this.options = options;
    this.imageFetcher = new ImageFetcher(logger, options);
  }

  /**
   * Creates Figma nodes from a parsed HTML tree.
   *
   * Uses batch processing to handle large files without blocking the UI.
   *
   * @param tree - Root parsed node
   * @param onProgress - Optional progress callback (0-1)
   * @returns Root Figma frame node
   */
  async createNodes(
    tree: ParsedNode,
    onProgress?: NodeProgressCallback
  ): Promise<FrameNode> {
    this.reset();

    // Count total nodes for progress calculation
    const totalNodes = this.countNodes(tree);
    this.logger.info(`Processing ${totalNodes} nodes`, 'creating-nodes');

    // Create the root frame with specified size
    const rootFrame = figma.createFrame();
    rootFrame.name = 'Imported HTML';

    // Apply frame size preset
    this.applyFrameSize(rootFrame);

    // Collect all nodes in a flat list for batch processing
    const nodeQueue = this.flattenTree(tree, rootFrame);

    // Process nodes in batches
    await this.processBatches(nodeQueue, totalNodes, onProgress);

    // Process images if enabled
    if (this.options.fetchImages && this.imageQueue.length > 0) {
      await this.processImages(onProgress);
    }

    // Resize root frame to fit content (only if auto mode)
    if (this.options.frameSize === 'auto' || !this.options.frameSize) {
      this.resizeFrameToFitContent(rootFrame);
    }

    return rootFrame;
  }

  /**
   * Resets the factory state for a new conversion.
   */
  private reset(): void {
    this.nodeCount = 0;
    this.textNodeCount = 0;
    this.autoLayoutFrameCount = 0;
    this.nodeMap.clear();
    this.imageQueue = [];
    this.cancelled = false;
    this.imageFetcher.reset();
  }

  /**
   * Cancels the current conversion.
   */
  cancel(): void {
    this.cancelled = true;
  }

  /**
   * Counts the total number of nodes in a tree.
   *
   * @param node - Root node to count from
   * @returns Total node count
   */
  private countNodes(node: ParsedNode): number {
    if (node.tagName === '__empty__') return 0;
    let count = 1;
    for (const child of node.children) {
      count += this.countNodes(child);
    }
    return count;
  }

  /**
   * Flattens the tree into a queue of nodes to process.
   *
   * @param parsed - Parsed node
   * @param parent - Parent Figma frame
   * @param depth - Current depth
   * @returns Queue of nodes to process
   */
  private flattenTree(
    parsed: ParsedNode,
    parent: FrameNode,
    depth = 0
  ): Array<{ parsed: ParsedNode; parent: FrameNode; depth: number }> {
    const queue: Array<{ parsed: ParsedNode; parent: FrameNode; depth: number }> = [];

    if (parsed.tagName === '__empty__') {
      return queue;
    }

    queue.push({ parsed, parent, depth });

    // If this will become a frame, prepare to add children
    const strategy = this.getNodeStrategy(parsed);
    if (strategy === 'frame') {
      // Children will be processed after this node is created
      // We'll handle this in processBatches
    }

    return queue;
  }

  /**
   * Processes nodes in batches to avoid blocking the UI.
   *
   * @param initialQueue - Initial queue of root-level nodes
   * @param totalNodes - Total node count for progress
   * @param onProgress - Progress callback
   */
  private async processBatches(
    initialQueue: Array<{ parsed: ParsedNode; parent: FrameNode; depth: number }>,
    totalNodes: number,
    onProgress?: NodeProgressCallback
  ): Promise<void> {
    // Use a stack for depth-first processing
    const stack: Array<{ parsed: ParsedNode; parent: FrameNode; depth: number }> = [...initialQueue];
    let processedInBatch = 0;

    while (stack.length > 0 && !this.cancelled) {
      const item = stack.pop()!;
      const { parsed, parent, depth } = item;

      if (parsed.tagName === '__empty__') continue;

      // Create the node
      const figmaNode = await this.createNode(parsed);
      if (!figmaNode) continue;

      // Set name and add to parent
      const nodeName = this.generateNodeName(parsed);
      figmaNode.name = nodeName;

      console.log(`📦 Adding ${figmaNode.type} "${nodeName}" to parent ${parent.name} (layoutMode: ${parent.layoutMode})`);
      parent.appendChild(figmaNode);

      // Store mapping
      this.nodeMap.set(parsed, figmaNode);
      this.nodeCount++;

      // Report progress
      if (onProgress) {
        onProgress(this.nodeCount / totalNodes);
      }

      // Add children to stack (in reverse order for correct processing)
      if (figmaNode.type === 'FRAME' && parsed.children.length > 0) {
        for (let i = parsed.children.length - 1; i >= 0; i--) {
          stack.push({
            parsed: parsed.children[i],
            parent: figmaNode,
            depth: depth + 1
          });
        }
      }

      // Batch yield to allow UI updates
      processedInBatch++;
      if (processedInBatch >= BATCH_CONFIG.BATCH_SIZE) {
        processedInBatch = 0;
        if (BATCH_CONFIG.BATCH_DELAY > 0) {
          await this.delay(BATCH_CONFIG.BATCH_DELAY);
        }
      }
    }
  }

  /**
   * Creates a delay for batch processing.
   *
   * @param ms - Milliseconds to delay
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Creates a single Figma node from a parsed node.
   *
   * @param parsed - Parsed HTML node
   * @returns Created Figma node or null
   */
  private async createNode(parsed: ParsedNode): Promise<SceneNode | null> {
    const strategy = this.getNodeStrategy(parsed);

    switch (strategy) {
      case 'text':
        this.textNodeCount++;
        return await this.createTextNode(parsed);

      case 'image':
        return this.createImageNode(parsed);

      case 'rectangle':
        return this.createRectangle(parsed);

      case 'frame':
      default:
        return this.createFrame(parsed);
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

    // Background image elements
    if (parsed.styles.backgroundImage && parsed.styles.backgroundImage !== 'none') {
      // Could also be treated as image, but we'll handle via styles
    }

    // Elements that are just visual containers (no children, no text)
    if (parsed.children.length === 0 && !parsed.textContent) {
      // Use rectangles ONLY for decorative elements, not for layout containers
      // If it's a div, it should be a frame so it can participate in layouts
      if (parsed.tagName === 'div' || parsed.tagName === 'section' || parsed.tagName === 'article') {
        return 'frame';
      }

      const hasVisualStyles = parsed.styles.backgroundColor ||
        parsed.styles.border ||
        parsed.styles.borderColor ||
        parsed.styles.boxShadow;

      if (hasVisualStyles) {
        return 'rectangle';
      }
    }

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

    // Check if this should use Auto Layout (flexbox)
    const useAutoLayout = shouldUseAutoLayout(parsed.styles);

    if (useAutoLayout) {
      console.log('🔧 Creating Auto Layout frame:', {
        tagName: parsed.tagName,
        classNames: parsed.classNames,
        display: parsed.styles.display,
        flexDirection: parsed.styles.flexDirection,
        gap: parsed.styles.gap,
        justifyContent: parsed.styles.justifyContent,
        alignItems: parsed.styles.alignItems,
        width: parsed.styles.width,
        height: parsed.styles.height,
        maxWidth: parsed.styles.maxWidth,
        padding: parsed.styles.padding
      });

      // Apply Auto Layout configuration
      const autoLayoutConfig = convertFlexboxToAutoLayout(parsed.styles);
      console.log('  → Config:', autoLayoutConfig);
      applyAutoLayout(frame, autoLayoutConfig);
      this.autoLayoutFrameCount++;

      // For Auto Layout frames, set explicit dimensions if specified
      if (parsed.styles.width) {
        const width = this.parseSize(parsed.styles.width, 100);
        frame.resize(Math.max(1, width), frame.height);
        console.log('  → Set width:', width);
      } else if (parsed.styles.maxWidth) {
        // Use max-width as the width for layout purposes
        const maxWidth = this.parseSize(parsed.styles.maxWidth, 800);
        frame.resize(Math.max(1, maxWidth), frame.height);
        frame.maxWidth = maxWidth;
        console.log('  → Set max-width:', maxWidth);
      }

      if (parsed.styles.height) {
        const height = this.parseSize(parsed.styles.height, 100);
        frame.resize(frame.width, Math.max(1, height));
        console.log('  → Set height:', height);
      }

      // Set min/max width constraints
      if (parsed.styles.minWidth) {
        const minWidth = this.parseSize(parsed.styles.minWidth, 0);
        if (minWidth > 0) frame.minWidth = minWidth;
      }
      if (parsed.styles.minHeight) {
        const minHeight = this.parseSize(parsed.styles.minHeight, 0);
        if (minHeight > 0) frame.minHeight = minHeight;
      }
      if (parsed.styles.maxHeight) {
        const maxHeight = this.parseSize(parsed.styles.maxHeight, 0);
        if (maxHeight > 0) frame.maxHeight = maxHeight;
      }

      console.log('  ✓ Frame created with layoutMode:', frame.layoutMode, 'size:', frame.width, 'x', frame.height);
    } else {
      // Set initial size for non-Auto Layout frames
      const width = this.parseSize(parsed.styles.width, 100);
      const height = this.parseSize(parsed.styles.height, 100);
      frame.resize(Math.max(1, width), Math.max(1, height));
    }

    // Remove default fill
    frame.fills = [];

    // Clip content by default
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

    // Load font (with caching) - try multiple fallbacks
    await this.loadFont(this.options.defaultFont, 'Regular');

    // Ensure font is set - if loadFont failed, try common fonts
    try {
      text.fontName = { family: this.options.defaultFont, style: 'Regular' };
    } catch {
      // Try Arial as fallback
      try {
        await figma.loadFontAsync({ family: 'Arial', style: 'Regular' });
        text.fontName = { family: 'Arial', style: 'Regular' };
      } catch {
        // Try Helvetica as last resort
        try {
          await figma.loadFontAsync({ family: 'Helvetica', style: 'Regular' });
          text.fontName = { family: 'Helvetica', style: 'Regular' };
        } catch {
          this.logger.error('Failed to load any font', 'creating-nodes');
          throw new Error('No fonts available');
        }
      }
    }

    // Set text content
    text.characters = parsed.textContent || '';

    // Auto-resize
    text.textAutoResize = 'WIDTH_AND_HEIGHT';

    return text;
  }

  /**
   * Creates an image node (rectangle that will be filled with image).
   *
   * @param parsed - Parsed HTML node
   * @returns Rectangle node
   */
  private createImageNode(parsed: ParsedNode): RectangleNode {
    const rect = figma.createRectangle();

    // Get dimensions
    const width = this.parseSize(
      parsed.attributes.width || parsed.styles.width,
      200
    );
    const height = this.parseSize(
      parsed.attributes.height || parsed.styles.height,
      150
    );

    rect.resize(Math.max(1, width), Math.max(1, height));

    // Create placeholder pattern with diagonal stripes
    rect.fills = [{
      type: 'SOLID',
      color: { r: 0.95, g: 0.95, b: 0.95 }
    }];

    // Add a subtle border to indicate it's an image placeholder
    rect.strokes = [{
      type: 'SOLID',
      color: { r: 0.8, g: 0.8, b: 0.85 }
    }];
    rect.strokeWeight = 2;
    rect.dashPattern = [8, 4];

    // Queue for image fetching
    const src = parsed.attributes.src || parsed.attributes['data-src'];
    if (src && this.options.fetchImages) {
      this.imageQueue.push({ node: rect, parsed });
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

    // Get dimensions from styles
    const width = this.parseSize(parsed.styles.width, 100);
    const height = this.parseSize(parsed.styles.height, 100);

    // Use min dimensions if specified
    const minWidth = parsed.styles.minWidth ? this.parseSize(parsed.styles.minWidth, width) : width;
    const minHeight = parsed.styles.minHeight ? this.parseSize(parsed.styles.minHeight, height) : height;

    rect.resize(Math.max(1, minWidth), Math.max(1, minHeight));

    // Remove default fill
    rect.fills = [];

    return rect;
  }

  /**
   * Processes queued images by fetching and embedding them.
   *
   * @param onProgress - Progress callback
   */
  private async processImages(onProgress?: NodeProgressCallback): Promise<void> {
    if (this.imageQueue.length === 0) return;

    this.logger.info(`Fetching ${this.imageQueue.length} images...`, 'creating-nodes');

    // Collect all URLs
    const urlMap = new Map<string, Array<{ node: RectangleNode; parsed: ParsedNode }>>();
    for (const item of this.imageQueue) {
      const src = item.parsed.attributes.src || item.parsed.attributes['data-src'];
      if (src) {
        const existing = urlMap.get(src) || [];
        existing.push(item);
        urlMap.set(src, existing);
      }
    }

    // Fetch all unique URLs
    const urls = Array.from(urlMap.keys());
    const results = await this.imageFetcher.fetchImages(urls, (completed, total) => {
      // Could update progress here if needed
    });

    // Apply images to nodes
    for (const [url, items] of urlMap.entries()) {
      const result = results.get(url);
      if (result?.success && result.image) {
        try {
          const figmaImage = createFigmaImage(result.image.data);

          for (const item of items) {
            // Determine scale mode from object-fit
            const objectFit = item.parsed.styles.objectFit;
            let scaleMode: 'FILL' | 'FIT' | 'CROP' | 'TILE' = 'FILL';

            if (objectFit === 'contain') {
              scaleMode = 'FIT';
            } else if (objectFit === 'cover') {
              scaleMode = 'FILL';
            } else if (objectFit === 'none') {
              scaleMode = 'CROP';
            }

            applyImageFill(item.node, figmaImage, scaleMode);
          }
        } catch (error) {
          this.logger.warning(
            `Failed to apply image: ${url.substring(0, 50)}...`,
            'creating-nodes'
          );
        }
      }
    }

    this.logger.info(
      `Images: ${this.imageFetcher.getEmbedCount()} loaded, ${this.imageFetcher.getFailCount()} failed`,
      'creating-nodes'
    );
  }

  /**
   * Loads a font with caching.
   *
   * @param family - Font family
   * @param style - Font style
   */
  private async loadFont(family: string, style: string): Promise<void> {
    const key = `${family}-${style}`;
    if (this.loadedFonts.has(key)) return;

    try {
      await figma.loadFontAsync({ family, style });
      this.loadedFonts.add(key);
    } catch {
      // Try fallback to default font
      if (family !== this.options.defaultFont) {
        try {
          await figma.loadFontAsync({ family: this.options.defaultFont, style: 'Regular' });
          this.loadedFonts.add(`${this.options.defaultFont}-Regular`);
        } catch {
          this.logger.warning(`Failed to load font: ${family}`, 'creating-nodes');
        }
      }
    }
  }

  /**
   * Generates a descriptive name for a Figma node.
   *
   * @param parsed - Parsed HTML node
   * @returns Node name string
   */
  private generateNodeName(parsed: ParsedNode): string {
    const parts: string[] = [parsed.tagName];

    if (parsed.id) {
      parts.push(`#${parsed.id}`);
    }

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
   * @param value - Size value string
   * @param defaultValue - Default value if parsing fails
   * @returns Size in pixels
   */
  private parseSize(value: string | undefined, defaultValue: number): number {
    if (!value) return defaultValue;

    const num = parseFloat(value);
    if (isNaN(num)) return defaultValue;

    if (value.endsWith('px')) return num;
    if (value.endsWith('em') || value.endsWith('rem')) return num * 16;
    if (value.endsWith('vh')) return num * 9; // Approximate
    if (value.endsWith('vw')) return num * 14.4; // Approximate

    return num;
  }

  /**
   * Resizes a frame to fit its content.
   * Also applies document flow layout if the frame doesn't use Auto Layout.
   *
   * @param frame - Frame to resize
   */
  private resizeFrameToFitContent(frame: FrameNode): void {
    if (frame.children.length === 0) return;

    // Apply document flow layout to frames without Auto Layout
    this.applyDocumentFlowLayout(frame);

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

    const padding = 20;
    const width = maxX - minX + padding * 2;
    const height = maxY - minY + padding * 2;

    for (const child of frame.children) {
      child.x = child.x - minX + padding;
      child.y = child.y - minY + padding;
    }

    frame.resize(Math.max(100, width), Math.max(100, height));
  }

  /**
   * Applies document flow layout to frames without Auto Layout.
   * Stacks children vertically, respecting margins.
   *
   * @param frame - Frame to apply layout to
   */
  private applyDocumentFlowLayout(frame: FrameNode): void {
    // Only apply to frames without Auto Layout
    if (frame.layoutMode !== 'NONE') return;

    // Recursively apply to child frames first
    for (const child of frame.children) {
      if (child.type === 'FRAME') {
        this.applyDocumentFlowLayout(child);
      }
    }

    // Skip if children already have explicit positions
    const hasExplicitPositions = Array.from(frame.children).some(child => {
      if (!('x' in child)) return false;
      const node = this.findParsedNode(child);
      return node && (node.styles.position === 'absolute' || node.styles.position === 'relative');
    });

    if (hasExplicitPositions) return;

    // Apply vertical stacking with margins
    let currentY = 0;

    for (const child of frame.children) {
      if (!('x' in child) || !('y' in child)) continue;

      const parsed = this.findParsedNode(child);
      if (!parsed) continue;

      // Parse margins
      const marginTop = this.parseSize(parsed.styles.marginTop, 0);
      const marginBottom = this.parseSize(parsed.styles.marginBottom, 0);

      // Apply margin-top
      currentY += marginTop;

      // Position the child
      child.x = 0;
      child.y = currentY;

      // Move to next position
      currentY += child.height + marginBottom;
    }
  }

  /**
   * Finds the parsed node for a Figma node.
   *
   * @param figmaNode - Figma node to find
   * @returns Parsed node or undefined
   */
  private findParsedNode(figmaNode: SceneNode): ParsedNode | undefined {
    for (const [parsed, node] of this.nodeMap.entries()) {
      if (node === figmaNode) return parsed;
    }
    return undefined;
  }

  /**
   * Gets the total count of nodes created.
   */
  getNodeCount(): number {
    return this.nodeCount;
  }

  /**
   * Gets the count of text nodes created.
   */
  getTextNodeCount(): number {
    return this.textNodeCount;
  }

  /**
   * Applies frame size preset to a frame.
   *
   * @param frame - Frame to resize
   */
  private applyFrameSize(frame: FrameNode): void {
    const { frameSize, frameWidth, frameHeight } = this.options;

    // Use custom dimensions if provided
    if (frameWidth && frameHeight) {
      frame.resize(frameWidth, frameHeight);
      return;
    }

    // Apply preset sizes
    switch (frameSize) {
      case 'mobile':
        frame.resize(375, 812); // iPhone 13/14 size
        break;
      case 'tablet':
        frame.resize(768, 1024); // iPad size
        break;
      case 'desktop':
        frame.resize(1440, 1024); // Standard desktop
        break;
      case 'auto':
      default:
        // Will be resized to fit content later
        frame.resize(100, 100);
        break;
    }
  }

  /**
   * Gets the node map for looking up Figma nodes by parsed node.
   */
  getNodeMap(): Map<ParsedNode, SceneNode> {
    return this.nodeMap;
  }

  /**
   * Gets the count of successfully embedded images.
   */
  getImagesEmbedded(): number {
    return this.imageFetcher.getEmbedCount();
  }

  /**
   * Gets the count of failed image fetches.
   */
  getImagesFailed(): number {
    return this.imageFetcher.getFailCount();
  }

  /**
   * Gets the count of frames with Auto Layout enabled.
   */
  getAutoLayoutFrameCount(): number {
    return this.autoLayoutFrameCount;
  }
}
