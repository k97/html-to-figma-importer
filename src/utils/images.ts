/**
 * HTML to Figma Importer - Image Fetcher Utility
 *
 * Handles fetching images from URLs and converting them to Figma-compatible
 * image data. Supports concurrent fetching with rate limiting and caching.
 *
 * @module utils/images
 */

import { Logger } from './logger';
import type { ConversionOptions } from '../types';

/**
 * Represents a fetched image with its data and metadata.
 */
export interface FetchedImage {
  /** Original image URL */
  url: string;
  /** Image data as Uint8Array */
  data: Uint8Array;
  /** Image width in pixels */
  width: number;
  /** Image height in pixels */
  height: number;
  /** Image MIME type */
  mimeType: string;
}

/**
 * Result of an image fetch operation.
 */
export interface ImageFetchResult {
  success: boolean;
  image?: FetchedImage;
  error?: string;
}

/**
 * Cache entry for fetched images.
 */
interface CacheEntry {
  result: ImageFetchResult;
  timestamp: number;
}

/**
 * ImageFetcher class for fetching and processing images.
 *
 * Provides concurrent image fetching with:
 * - Rate limiting to avoid overwhelming servers
 * - In-memory caching for duplicate URLs
 * - Timeout handling
 * - Error recovery
 *
 * @example
 * const fetcher = new ImageFetcher(logger, options);
 * const result = await fetcher.fetchImage('https://example.com/image.png');
 * if (result.success && result.image) {
 *   // Use result.image.data
 * }
 */
export class ImageFetcher {
  /** Logger instance */
  private logger: Logger;

  /** Conversion options */
  private options: ConversionOptions;

  /** Image cache */
  private cache: Map<string, CacheEntry> = new Map();

  /** Cache TTL in milliseconds (5 minutes) */
  private readonly CACHE_TTL = 5 * 60 * 1000;

  /** Currently active fetch count */
  private activeFetches = 0;

  /** Queue of pending fetch requests */
  private fetchQueue: Array<{
    url: string;
    resolve: (result: ImageFetchResult) => void;
  }> = [];

  /** Count of successfully embedded images */
  private embedCount = 0;

  /** Count of failed image fetches */
  private failCount = 0;

  /**
   * Creates a new ImageFetcher instance.
   *
   * @param logger - Logger instance for reporting
   * @param options - Conversion options with fetch settings
   */
  constructor(logger: Logger, options: ConversionOptions) {
    this.logger = logger;
    this.options = options;
  }

  /**
   * Fetches an image from a URL.
   *
   * @param url - Image URL to fetch
   * @returns Promise resolving to fetch result
   */
  async fetchImage(url: string): Promise<ImageFetchResult> {
    // Check cache first
    const cached = this.getFromCache(url);
    if (cached) {
      return cached;
    }

    // Resolve relative URLs
    const absoluteURL = this.resolveURL(url);
    if (!absoluteURL) {
      return {
        success: false,
        error: `Invalid URL: ${url}`
      };
    }

    // Queue the fetch if at capacity
    if (this.activeFetches >= this.options.maxConcurrentFetches) {
      return this.queueFetch(absoluteURL);
    }

    return this.executeFetch(absoluteURL);
  }

  /**
   * Fetches multiple images concurrently with rate limiting.
   *
   * @param urls - Array of image URLs to fetch
   * @param onProgress - Optional progress callback
   * @returns Promise resolving to array of fetch results
   */
  async fetchImages(
    urls: string[],
    onProgress?: (completed: number, total: number) => void
  ): Promise<Map<string, ImageFetchResult>> {
    const results = new Map<string, ImageFetchResult>();
    const uniqueURLs = [...new Set(urls)];
    let completed = 0;

    // Process in batches
    const batchSize = this.options.maxConcurrentFetches;
    for (let i = 0; i < uniqueURLs.length; i += batchSize) {
      const batch = uniqueURLs.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(async (url) => {
          const result = await this.fetchImage(url);
          completed++;
          if (onProgress) {
            onProgress(completed, uniqueURLs.length);
          }
          return { url, result };
        })
      );

      for (const { url, result } of batchResults) {
        results.set(url, result);
      }
    }

    return results;
  }

  /**
   * Resolves a potentially relative URL to an absolute URL.
   *
   * @param url - URL to resolve
   * @returns Absolute URL or null if invalid
   */
  private resolveURL(url: string): string | null {
    if (!url) return null;

    // Handle data URLs
    if (url.startsWith('data:')) {
      return url;
    }

    // Handle protocol-relative URLs
    if (url.startsWith('//')) {
      return `https:${url}`;
    }

    // Handle absolute URLs
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }

    // Handle relative URLs with base URL
    if (this.options.baseURL) {
      try {
        return new URL(url, this.options.baseURL).href;
      } catch {
        return null;
      }
    }

    // Cannot resolve relative URL without base
    return null;
  }

  /**
   * Gets an image from cache if available and not expired.
   *
   * @param url - URL to look up
   * @returns Cached result or undefined
   */
  private getFromCache(url: string): ImageFetchResult | undefined {
    const entry = this.cache.get(url);
    if (!entry) return undefined;

    // Check if expired
    if (Date.now() - entry.timestamp > this.CACHE_TTL) {
      this.cache.delete(url);
      return undefined;
    }

    return entry.result;
  }

  /**
   * Adds a result to the cache.
   *
   * @param url - URL to cache
   * @param result - Fetch result to cache
   */
  private addToCache(url: string, result: ImageFetchResult): void {
    this.cache.set(url, {
      result,
      timestamp: Date.now()
    });
  }

  /**
   * Queues a fetch request for later execution.
   *
   * @param url - URL to fetch
   * @returns Promise resolving to fetch result
   */
  private queueFetch(url: string): Promise<ImageFetchResult> {
    return new Promise((resolve) => {
      this.fetchQueue.push({ url, resolve });
    });
  }

  /**
   * Processes the next item in the fetch queue.
   */
  private processQueue(): void {
    if (this.fetchQueue.length === 0) return;
    if (this.activeFetches >= this.options.maxConcurrentFetches) return;

    const next = this.fetchQueue.shift();
    if (next) {
      this.executeFetch(next.url).then(next.resolve);
    }
  }

  /**
   * Executes the actual image fetch.
   *
   * @param url - Absolute URL to fetch
   * @returns Promise resolving to fetch result
   */
  private async executeFetch(url: string): Promise<ImageFetchResult> {
    this.activeFetches++;

    try {
      // Handle data URLs
      if (url.startsWith('data:')) {
        const result = this.parseDataURL(url);
        this.addToCache(url, result);
        if (result.success) this.embedCount++;
        else this.failCount++;
        return result;
      }

      // Fetch with timeout using Promise.race (AbortController not available in Figma sandbox)
      const fetchPromise = fetch(url, {
        headers: {
          'Accept': 'image/*'
        }
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Timeout')), this.options.imageFetchTimeout);
      });

      const response = await Promise.race([fetchPromise, timeoutPromise]);

      if (!response.ok) {
        const result: ImageFetchResult = {
          success: false,
          error: `HTTP ${response.status}: ${response.statusText}`
        };
        this.addToCache(url, result);
        this.failCount++;
        this.logger.warning(`Failed to fetch image: ${url}`, 'creating-nodes', result.error);
        return result;
      }

      // Get content type
      const contentType = response.headers.get('content-type') || 'image/png';
      if (!contentType.startsWith('image/')) {
        const result: ImageFetchResult = {
          success: false,
          error: `Invalid content type: ${contentType}`
        };
        this.addToCache(url, result);
        this.failCount++;
        return result;
      }

      // Get image data
      const arrayBuffer = await response.arrayBuffer();
      const data = new Uint8Array(arrayBuffer);

      // Get image dimensions (simplified - Figma will handle this)
      const result: ImageFetchResult = {
        success: true,
        image: {
          url,
          data,
          width: 0, // Will be set when creating the image in Figma
          height: 0,
          mimeType: contentType
        }
      };

      this.addToCache(url, result);
      this.embedCount++;
      this.logger.info(`Fetched image: ${url.substring(0, 50)}...`, 'creating-nodes');
      return result;

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const result: ImageFetchResult = {
        success: false,
        error: errorMessage.includes('aborted') ? 'Timeout' : errorMessage
      };
      this.addToCache(url, result);
      this.failCount++;
      this.logger.warning(`Failed to fetch image: ${url}`, 'creating-nodes', result.error);
      return result;

    } finally {
      this.activeFetches--;
      this.processQueue();
    }
  }

  /**
   * Parses a data URL into image data.
   *
   * @param dataURL - Data URL to parse
   * @returns Fetch result with parsed data
   */
  private parseDataURL(dataURL: string): ImageFetchResult {
    try {
      // Parse data URL format: data:[<mediatype>][;base64],<data>
      const match = dataURL.match(/^data:([^;,]+)?(?:;base64)?,(.+)$/);
      if (!match) {
        return {
          success: false,
          error: 'Invalid data URL format'
        };
      }

      const mimeType = match[1] || 'image/png';
      const base64Data = match[2];

      // Decode base64
      const binaryString = atob(base64Data);
      const data = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        data[i] = binaryString.charCodeAt(i);
      }

      return {
        success: true,
        image: {
          url: dataURL.substring(0, 50) + '...',
          data,
          width: 0,
          height: 0,
          mimeType
        }
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to parse data URL'
      };
    }
  }

  /**
   * Gets the count of successfully embedded images.
   *
   * @returns Embed count
   */
  getEmbedCount(): number {
    return this.embedCount;
  }

  /**
   * Gets the count of failed image fetches.
   *
   * @returns Fail count
   */
  getFailCount(): number {
    return this.failCount;
  }

  /**
   * Clears the image cache.
   */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * Resets counters for a new conversion.
   */
  reset(): void {
    this.embedCount = 0;
    this.failCount = 0;
    this.fetchQueue = [];
    this.activeFetches = 0;
  }
}

/**
 * Creates a Figma image from fetched image data.
 *
 * @param imageData - Fetched image data
 * @returns Figma Image hash
 */
export function createFigmaImage(imageData: Uint8Array): Image {
  return figma.createImage(imageData);
}

/**
 * Applies an image fill to a Figma node.
 *
 * @param node - Node to apply fill to
 * @param image - Figma image
 * @param scaleMode - Image scale mode
 */
export function applyImageFill(
  node: GeometryMixin,
  image: Image,
  scaleMode: 'FILL' | 'FIT' | 'CROP' | 'TILE' = 'FILL'
): void {
  node.fills = [{
    type: 'IMAGE',
    imageHash: image.hash,
    scaleMode
  }];
}
