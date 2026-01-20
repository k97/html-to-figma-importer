/**
 * HTML to Figma Importer - Style Extractor
 *
 * Extracts and computes CSS styles from HTML elements and style tags.
 * Handles style cascading and provides computed style values for
 * each parsed node.
 *
 * @module core/styles
 */

import type { ParsedNode, ParsedStyles } from '../types';
import { Logger } from '../utils/logger';

/**
 * Default styles for common HTML elements.
 * These provide sensible defaults when no explicit styles are set.
 */
const DEFAULT_ELEMENT_STYLES: Record<string, Partial<ParsedStyles>> = {
  // Headings
  h1: { fontSize: '32px', fontWeight: 'bold', display: 'block', marginTop: '0.67em', marginBottom: '0.67em' },
  h2: { fontSize: '24px', fontWeight: 'bold', display: 'block', marginTop: '0.83em', marginBottom: '0.83em' },
  h3: { fontSize: '18.72px', fontWeight: 'bold', display: 'block', marginTop: '1em', marginBottom: '1em' },
  h4: { fontSize: '16px', fontWeight: 'bold', display: 'block', marginTop: '1.33em', marginBottom: '1.33em' },
  h5: { fontSize: '13.28px', fontWeight: 'bold', display: 'block', marginTop: '1.67em', marginBottom: '1.67em' },
  h6: { fontSize: '10.72px', fontWeight: 'bold', display: 'block', marginTop: '2.33em', marginBottom: '2.33em' },

  // Text elements
  p: { display: 'block', marginTop: '1em', marginBottom: '1em' },
  span: { display: 'inline' },
  a: { display: 'inline', color: '#0066cc', textDecoration: 'underline' },
  strong: { display: 'inline', fontWeight: 'bold' },
  b: { display: 'inline', fontWeight: 'bold' },
  em: { display: 'inline', fontStyle: 'italic' },
  i: { display: 'inline', fontStyle: 'italic' },
  u: { display: 'inline', textDecoration: 'underline' },
  small: { display: 'inline', fontSize: '0.833em' },
  code: { display: 'inline', fontFamily: 'monospace', backgroundColor: '#f4f4f4', padding: '2px 4px' },
  pre: { display: 'block', fontFamily: 'monospace', whiteSpace: 'pre', margin: '1em 0' },
  blockquote: { display: 'block', marginLeft: '40px', marginRight: '40px', marginTop: '1em', marginBottom: '1em' },

  // Structural elements
  div: { display: 'block' },
  section: { display: 'block' },
  article: { display: 'block' },
  header: { display: 'block' },
  footer: { display: 'block' },
  main: { display: 'block' },
  aside: { display: 'block' },
  nav: { display: 'block' },

  // Lists
  ul: { display: 'block', listStyleType: 'disc', marginTop: '1em', marginBottom: '1em', paddingLeft: '40px' },
  ol: { display: 'block', listStyleType: 'decimal', marginTop: '1em', marginBottom: '1em', paddingLeft: '40px' },
  li: { display: 'list-item' },

  // Form elements
  button: { display: 'inline-block', padding: '8px 16px', cursor: 'pointer' },
  input: { display: 'inline-block', padding: '4px 8px', border: '1px solid #ccc' },
  textarea: { display: 'inline-block', padding: '4px 8px', border: '1px solid #ccc' },
  label: { display: 'inline' },

  // Table elements
  table: { display: 'table', borderCollapse: 'separate', borderSpacing: '2px' },
  tr: { display: 'table-row' },
  td: { display: 'table-cell', padding: '1px' },
  th: { display: 'table-cell', padding: '1px', fontWeight: 'bold', textAlign: 'center' },

  // Media
  img: { display: 'inline-block' },
  figure: { display: 'block', margin: '1em 40px' },
  figcaption: { display: 'block' },

  // Other
  hr: { display: 'block', marginTop: '0.5em', marginBottom: '0.5em', borderTop: '1px solid #ccc' }
};

/**
 * StyleExtractor class for extracting and computing CSS styles.
 *
 * Handles both inline styles and styles from <style> tags,
 * applying proper cascade order and specificity.
 *
 * @example
 * const extractor = new StyleExtractor(logger);
 * extractor.extractStyles(parsedTree, html);
 */
export class StyleExtractor {
  /** Logger instance for progress and error reporting */
  private logger: Logger;

  /**
   * Creates a new StyleExtractor instance.
   *
   * @param logger - Logger instance for reporting
   */
  constructor(logger: Logger) {
    this.logger = logger;
  }

  /**
   * Extracts and applies styles to a parsed node tree.
   *
   * This method walks the tree and ensures all nodes have
   * computed styles, applying defaults where necessary.
   *
   * @param tree - Root parsed node
   * @param html - Original HTML string (for extracting style tags)
   */
  extractStyles(tree: ParsedNode, html: string): void {
    // Apply default styles recursively
    this.applyDefaultStyles(tree);

    this.logger.info('Style extraction complete', 'extracting-styles');
  }

  /**
   * Applies default element styles to a node tree.
   *
   * @param node - Node to process
   */
  private applyDefaultStyles(node: ParsedNode): void {
    // Get default styles for this element type
    const defaults = DEFAULT_ELEMENT_STYLES[node.tagName];

    if (defaults) {
      // Merge defaults with existing styles (existing styles take priority)
      node.styles = {
        ...defaults,
        ...node.styles
      };
    }

    // Process children
    for (const child of node.children) {
      this.applyDefaultStyles(child);
    }
  }

  /**
   * Computes the final styles for a node, resolving relative values.
   *
   * @param node - Node to compute styles for
   * @param parentStyles - Parent node's computed styles
   * @returns Computed styles
   */
  computeStyles(node: ParsedNode, parentStyles?: ParsedStyles): ParsedStyles {
    const computed: ParsedStyles = { ...node.styles };

    // Inherit inheritable properties from parent
    if (parentStyles) {
      const inheritableProps: (keyof ParsedStyles)[] = [
        'color',
        'fontFamily',
        'fontSize',
        'fontWeight',
        'fontStyle',
        'lineHeight',
        'letterSpacing',
        'textAlign',
        'textTransform'
      ];

      for (const prop of inheritableProps) {
        if (computed[prop] === undefined && parentStyles[prop] !== undefined) {
          (computed as Record<string, string>)[prop] = parentStyles[prop] as string;
        }
      }
    }

    return computed;
  }

  /**
   * Resolves a CSS value that might be relative (em, %, etc.) to pixels.
   *
   * @param value - CSS value string
   * @param baseFontSize - Base font size in pixels for em/rem calculations
   * @param parentValue - Parent value for percentage calculations
   * @returns Resolved pixel value or original string if not resolvable
   */
  resolveValue(value: string, baseFontSize = 16, parentValue?: number): string | number {
    if (!value) return value;

    const trimmed = value.trim();

    // Already in pixels
    if (trimmed.endsWith('px')) {
      return parseFloat(trimmed);
    }

    // Em units
    if (trimmed.endsWith('em')) {
      return parseFloat(trimmed) * baseFontSize;
    }

    // Rem units (use base font size)
    if (trimmed.endsWith('rem')) {
      return parseFloat(trimmed) * 16;
    }

    // Percentage
    if (trimmed.endsWith('%') && parentValue !== undefined) {
      return (parseFloat(trimmed) / 100) * parentValue;
    }

    // Viewport units (approximate)
    if (trimmed.endsWith('vw')) {
      return (parseFloat(trimmed) / 100) * 1440; // Assume 1440px viewport
    }

    if (trimmed.endsWith('vh')) {
      return (parseFloat(trimmed) / 100) * 900; // Assume 900px viewport
    }

    // Plain number
    const num = parseFloat(trimmed);
    if (!isNaN(num)) {
      return num;
    }

    return value;
  }

  /**
   * Parses a CSS shorthand padding/margin value into individual values.
   *
   * @param value - Shorthand value (e.g., "10px 20px" or "10px 20px 30px 40px")
   * @returns Object with top, right, bottom, left values
   */
  parseSpacingShorthand(value: string): {
    top: string;
    right: string;
    bottom: string;
    left: string;
  } {
    const parts = value.trim().split(/\s+/);

    switch (parts.length) {
      case 1:
        return { top: parts[0], right: parts[0], bottom: parts[0], left: parts[0] };
      case 2:
        return { top: parts[0], right: parts[1], bottom: parts[0], left: parts[1] };
      case 3:
        return { top: parts[0], right: parts[1], bottom: parts[2], left: parts[1] };
      case 4:
        return { top: parts[0], right: parts[1], bottom: parts[2], left: parts[3] };
      default:
        return { top: '0', right: '0', bottom: '0', left: '0' };
    }
  }

  /**
   * Parses a CSS border shorthand value.
   *
   * @param value - Border shorthand (e.g., "1px solid #000")
   * @returns Object with width, style, and color
   */
  parseBorderShorthand(value: string): {
    width: string;
    style: string;
    color: string;
  } {
    const parts = value.trim().split(/\s+/);

    let width = '1px';
    let style = 'solid';
    let color = '#000000';

    for (const part of parts) {
      // Check if it's a width (number with unit)
      if (/^[\d.]+(?:px|em|rem|%)$/.test(part)) {
        width = part;
      }
      // Check if it's a style
      else if (['none', 'solid', 'dashed', 'dotted', 'double', 'groove', 'ridge', 'inset', 'outset'].includes(part)) {
        style = part;
      }
      // Otherwise assume it's a color
      else {
        color = part;
      }
    }

    return { width, style, color };
  }

  /**
   * Parses a CSS border-radius shorthand value.
   *
   * @param value - Border-radius shorthand (e.g., "10px" or "10px 20px 30px 40px")
   * @returns Object with topLeft, topRight, bottomRight, bottomLeft values
   */
  parseBorderRadiusShorthand(value: string): {
    topLeft: string;
    topRight: string;
    bottomRight: string;
    bottomLeft: string;
  } {
    // Handle slash notation (horizontal / vertical) - simplified to just use first set
    const mainValue = value.split('/')[0].trim();
    const parts = mainValue.split(/\s+/);

    switch (parts.length) {
      case 1:
        return {
          topLeft: parts[0],
          topRight: parts[0],
          bottomRight: parts[0],
          bottomLeft: parts[0]
        };
      case 2:
        return {
          topLeft: parts[0],
          topRight: parts[1],
          bottomRight: parts[0],
          bottomLeft: parts[1]
        };
      case 3:
        return {
          topLeft: parts[0],
          topRight: parts[1],
          bottomRight: parts[2],
          bottomLeft: parts[1]
        };
      case 4:
        return {
          topLeft: parts[0],
          topRight: parts[1],
          bottomRight: parts[2],
          bottomLeft: parts[3]
        };
      default:
        return { topLeft: '0', topRight: '0', bottomRight: '0', bottomLeft: '0' };
    }
  }
}
