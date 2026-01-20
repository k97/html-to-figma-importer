/**
 * HTML to Figma Importer - HTML Parser
 *
 * Parses HTML strings into a structured tree representation that can be
 * converted to Figma nodes. Handles nested elements, extracts text content,
 * and captures relevant attributes.
 *
 * @module core/parser
 */

import type {
  ParsedNode,
  ParsedStyles,
  ConversionOptions,
  SKIP_ELEMENTS,
  MAX_DEPTH
} from '../types';
import { Logger } from '../utils/logger';

/**
 * HTML elements that should be skipped during parsing.
 */
const SKIP_ELEMENT_SET = new Set([
  'script',
  'style',
  'link',
  'meta',
  'head',
  'noscript',
  'template',
  'svg',
  'iframe',
  'object',
  'embed',
  'video',
  'audio',
  'canvas',
  'map',
  'area'
]);

/**
 * HTML elements that are self-closing/void elements.
 */
const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr'
]);

/**
 * HTMLParser class for parsing HTML strings into structured trees.
 *
 * Uses the browser's DOMParser API for reliable HTML parsing, then
 * converts the DOM tree into our internal ParsedNode representation.
 *
 * @example
 * const parser = new HTMLParser(logger, options);
 * const tree = parser.parse('<div class="container"><p>Hello</p></div>');
 */
export class HTMLParser {
  /** Logger instance for progress and error reporting */
  private logger: Logger;

  /** Conversion options */
  private options: ConversionOptions;

  /** Count of elements parsed */
  private elementCount = 0;

  /** Map of parsed style rules from <style> tags */
  private styleRules: Map<string, ParsedStyles> = new Map();

  /**
   * Creates a new HTMLParser instance.
   *
   * @param logger - Logger instance for reporting
   * @param options - Conversion options
   */
  constructor(logger: Logger, options: ConversionOptions) {
    this.logger = logger;
    this.options = options;
  }

  /**
   * Parses an HTML string into a structured tree.
   *
   * @param html - HTML string to parse
   * @returns Root ParsedNode representing the HTML structure
   *
   * @example
   * const tree = parser.parse('<div><p>Hello World</p></div>');
   * console.log(tree.children[0].textContent); // "Hello World"
   */
  parse(html: string): ParsedNode {
    this.elementCount = 0;
    this.styleRules.clear();

    // Create a DOM parser
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    // Extract style rules from <style> tags
    this.extractStyleRules(doc);

    // Find the body or root element
    const body = doc.body;
    if (!body) {
      this.logger.error('No body element found in HTML');
      return this.createEmptyNode();
    }

    // Parse the DOM tree
    const rootNode = this.parseElement(body, 0);

    this.logger.info(`Parsed ${this.elementCount} elements`, 'parsing');

    return rootNode;
  }

  /**
   * Extracts CSS rules from <style> tags in the document.
   *
   * @param doc - Parsed HTML document
   */
  private extractStyleRules(doc: Document): void {
    const styleTags = doc.querySelectorAll('style');

    styleTags.forEach((styleTag) => {
      try {
        const cssText = styleTag.textContent || '';
        this.parseCSSRules(cssText);
      } catch (error) {
        this.logger.warning('Failed to parse style tag', 'parsing');
      }
    });
  }

  /**
   * Parses CSS rules from a CSS text string.
   *
   * @param cssText - CSS text to parse
   */
  private parseCSSRules(cssText: string): void {
    // Simple CSS rule parsing - matches selector { properties }
    const ruleRegex = /([^{}]+)\s*\{([^{}]+)\}/g;
    let match;

    while ((match = ruleRegex.exec(cssText)) !== null) {
      const selector = match[1].trim();
      const properties = match[2].trim();

      // Parse the properties
      const styles = this.parseInlineStyles(properties);

      // Store by selector (class, id, or tag)
      this.styleRules.set(selector, styles);
    }
  }

  /**
   * Parses a DOM element into a ParsedNode.
   *
   * @param element - DOM element to parse
   * @param depth - Current parsing depth
   * @returns Parsed node representation
   */
  private parseElement(element: Element, depth: number): ParsedNode {
    // Check depth limit
    if (depth > this.options.maxDepth) {
      this.logger.warning(`Max depth (${this.options.maxDepth}) exceeded, skipping children`, 'parsing');
      return this.createEmptyNode();
    }

    const tagName = element.tagName.toLowerCase();

    // Skip certain elements
    if (SKIP_ELEMENT_SET.has(tagName)) {
      return this.createEmptyNode();
    }

    this.elementCount++;

    // Get element attributes
    const id = element.id || undefined;
    const classNames = element.className
      ? element.className.split(/\s+/).filter(Boolean)
      : [];
    const attributes = this.getAttributes(element);

    // Get inline styles
    const inlineStyles = this.parseInlineStyles(
      element.getAttribute('style') || ''
    );

    // Merge with stylesheet styles
    const mergedStyles = this.mergeStyles(tagName, id, classNames, inlineStyles);

    // Check visibility
    if (!this.options.includeHidden && this.isHidden(mergedStyles)) {
      return this.createEmptyNode();
    }

    // Get text content (only direct text, not from children)
    const textContent = this.getDirectTextContent(element);

    // Parse children
    const children: ParsedNode[] = [];
    for (const child of Array.from(element.children)) {
      const parsedChild = this.parseElement(child, depth + 1);
      if (parsedChild.tagName !== '__empty__') {
        children.push(parsedChild);
      }
    }

    // Determine if this is a text node
    const isTextNode = textContent.length > 0 && children.length === 0;

    return {
      tagName,
      id,
      classNames,
      styles: mergedStyles,
      textContent: textContent || undefined,
      children,
      attributes,
      isTextNode,
      originalHTML: element.outerHTML.slice(0, 200) // Store first 200 chars for debugging
    };
  }

  /**
   * Gets the direct text content of an element (not including child elements).
   *
   * @param element - DOM element
   * @returns Direct text content
   */
  private getDirectTextContent(element: Element): string {
    let text = '';

    for (const node of Array.from(element.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent || '';
      }
    }

    return text.trim();
  }

  /**
   * Gets all attributes from an element as a key-value record.
   *
   * @param element - DOM element
   * @returns Attributes record
   */
  private getAttributes(element: Element): Record<string, string> {
    const attrs: Record<string, string> = {};

    for (const attr of Array.from(element.attributes)) {
      // Skip style, class, and id as they're handled separately
      if (attr.name !== 'style' && attr.name !== 'class' && attr.name !== 'id') {
        attrs[attr.name] = attr.value;
      }
    }

    return attrs;
  }

  /**
   * Parses inline style string into ParsedStyles object.
   *
   * @param styleString - CSS style string (e.g., "color: red; font-size: 16px")
   * @returns ParsedStyles object
   */
  private parseInlineStyles(styleString: string): ParsedStyles {
    const styles: ParsedStyles = {};

    if (!styleString) {
      return styles;
    }

    // Split by semicolons and parse each property
    const declarations = styleString.split(';');

    for (const declaration of declarations) {
      const [property, ...valueParts] = declaration.split(':');
      if (property && valueParts.length > 0) {
        const prop = property.trim();
        const value = valueParts.join(':').trim();

        if (prop && value) {
          // Convert CSS property name to camelCase
          const camelProp = this.cssPropertyToCamelCase(prop);
          (styles as Record<string, string>)[camelProp] = value;
        }
      }
    }

    return styles;
  }

  /**
   * Converts a CSS property name to camelCase.
   *
   * @param property - CSS property name (e.g., "font-size")
   * @returns camelCase property name (e.g., "fontSize")
   */
  private cssPropertyToCamelCase(property: string): string {
    return property.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  }

  /**
   * Merges styles from different sources (tag defaults, stylesheet, inline).
   *
   * @param tagName - HTML tag name
   * @param id - Element ID
   * @param classNames - Element class names
   * @param inlineStyles - Inline styles
   * @returns Merged styles
   */
  private mergeStyles(
    tagName: string,
    id: string | undefined,
    classNames: string[],
    inlineStyles: ParsedStyles
  ): ParsedStyles {
    let merged: ParsedStyles = {};

    // Apply tag styles
    const tagStyles = this.styleRules.get(tagName);
    if (tagStyles) {
      merged = { ...merged, ...tagStyles };
    }

    // Apply class styles (in order)
    for (const className of classNames) {
      const classStyles = this.styleRules.get(`.${className}`);
      if (classStyles) {
        merged = { ...merged, ...classStyles };
      }
    }

    // Apply ID styles
    if (id) {
      const idStyles = this.styleRules.get(`#${id}`);
      if (idStyles) {
        merged = { ...merged, ...idStyles };
      }
    }

    // Apply inline styles (highest priority)
    merged = { ...merged, ...inlineStyles };

    return merged;
  }

  /**
   * Checks if an element should be hidden based on its styles.
   *
   * @param styles - Element styles
   * @returns True if the element is hidden
   */
  private isHidden(styles: ParsedStyles): boolean {
    if (styles.display === 'none') return true;
    if (styles.visibility === 'hidden') return true;
    if (styles.opacity === '0') return true;
    return false;
  }

  /**
   * Creates an empty placeholder node for skipped elements.
   *
   * @returns Empty ParsedNode
   */
  private createEmptyNode(): ParsedNode {
    return {
      tagName: '__empty__',
      classNames: [],
      styles: {},
      children: [],
      attributes: {},
      isTextNode: false
    };
  }

  /**
   * Gets the total count of elements parsed.
   *
   * @returns Element count
   */
  getElementCount(): number {
    return this.elementCount;
  }

  /**
   * Gets the extracted style rules.
   *
   * @returns Map of selector to styles
   */
  getStyleRules(): Map<string, ParsedStyles> {
    return new Map(this.styleRules);
  }
}
