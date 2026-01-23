/**
 * HTML to Figma Importer - Main Plugin Code
 *
 * This is the entry point for the Figma plugin. It handles:
 * - Plugin initialization and UI setup
 * - Message handling between UI and plugin
 * - Orchestrating the HTML to Figma conversion process
 *
 * @module code
 */

import type {
  PluginMessage,
  ConvertHTMLMessage,
  FetchURLMessage,
  ConversionOptions,
  ConversionResult,
  ConversionStats,
  LogEntry,
  ConversionStage
} from './types';

import { Logger } from './utils/logger';
import { HTMLParser } from './core/parser';
import { StyleExtractor } from './core/styles';
import { NodeFactory } from './core/nodes';
import { StyleApplicator } from './core/applicator';

// =============================================================================
// CONSTANTS
// =============================================================================

/** Plugin UI dimensions */
const UI_WIDTH = 320;
const UI_HEIGHT = 520;

// =============================================================================
// PLUGIN STATE
// =============================================================================

/** Logger instance for the current conversion */
let logger: Logger | null = null;

/** Flag to track if conversion should be cancelled */
let shouldCancel = false;

// =============================================================================
// UI COMMUNICATION
// =============================================================================

/**
 * Sends a progress update to the UI.
 *
 * @param progress - Progress percentage (0-100)
 * @param stage - Current conversion stage
 * @param message - Human-readable progress message
 */
function sendProgressUpdate(progress: number, stage: ConversionStage, message: string): void {
  figma.ui.postMessage({
    type: 'progress-update',
    progress,
    stage,
    message
  });
}

/**
 * Sends a log entry to the UI.
 *
 * @param entry - Log entry to send
 */
function sendLogEntry(entry: LogEntry): void {
  figma.ui.postMessage({
    type: 'log-entry',
    entry
  });
}

/**
 * Sends conversion complete message to the UI.
 *
 * @param stats - Conversion statistics
 */
function sendConversionComplete(stats: ConversionStats): void {
  figma.ui.postMessage({
    type: 'conversion-complete',
    stats
  });
}

/**
 * Sends conversion error message to the UI.
 *
 * @param error - Error message
 * @param details - Optional error details
 */
function sendConversionError(error: string, details?: string): void {
  figma.ui.postMessage({
    type: 'conversion-error',
    error,
    details
  });
}

// =============================================================================
// URL FETCHING
// =============================================================================

/**
 * Fetches HTML content from a URL.
 *
 * @param url - URL to fetch HTML from
 * @returns Promise resolving to HTML content
 * @throws Error if fetch fails
 */
async function fetchHTMLFromURL(url: string): Promise<string> {
  try {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('text/plain')) {
      console.warn(`Unexpected content type: ${contentType}`);
    }

    return await response.text();
  } catch (error) {
    if (error instanceof Error) {
      const errorMessage = error.message.toLowerCase();

      // TypeErrors with "failed to fetch" are almost always CORS issues in browser environments
      if (error instanceof TypeError && errorMessage.includes('failed to fetch')) {
        throw new Error('CORS_ERROR');
      }

      // Explicit CORS or access-control errors
      if (errorMessage.includes('cors') || errorMessage.includes('access-control')) {
        throw new Error('CORS_ERROR');
      }

      // Network connectivity errors
      if (errorMessage.includes('network') || errorMessage.includes('dns') || errorMessage.includes('unreachable')) {
        throw new Error('NETWORK_ERROR');
      }

      // Timeout errors
      if (errorMessage.includes('timeout')) {
        throw new Error('TIMEOUT_ERROR');
      }

      // Pass through other errors as-is
      throw error;
    }
    throw new Error('Failed to fetch URL: Unknown error');
  }
}

// =============================================================================
// CONVERSION PIPELINE
// =============================================================================

/**
 * Main conversion function that orchestrates the entire HTML to Figma process.
 *
 * @param html - HTML string to convert
 * @param options - Conversion options
 * @param fileName - Optional file name for the resulting frame
 * @returns Promise resolving to conversion result
 */
async function convertHTMLToFigma(
  html: string,
  options: ConversionOptions,
  fileName?: string
): Promise<ConversionResult> {
  const startTime = Date.now();

  // Initialize logger
  logger = new Logger((entry) => sendLogEntry(entry));

  // Initialize statistics
  const stats: ConversionStats = {
    totalElements: 0,
    nodesCreated: 0,
    textNodesCreated: 0,
    autoLayoutFrames: 0,
    imagesEmbedded: 0,
    imagesFailed: 0,
    warnings: 0,
    errors: 0,
    conversionTime: 0
  };

  try {
    // Reset cancel flag
    shouldCancel = false;

    console.log('🚀 Starting HTML to Figma conversion');
    console.log('Options:', options);

    // ==========================================================================
    // STAGE 1: Parsing (0-15%)
    // ==========================================================================
    sendProgressUpdate(0, 'parsing', 'Parsing HTML structure...');
    logger.info('Starting HTML parsing', 'parsing');

    const parser = new HTMLParser(logger, options);
    const parsedTree = parser.parse(html);

    if (shouldCancel) {
      logger.info('Conversion cancelled by user');
      return { success: false, stats, logs: logger.getLogs() };
    }

    stats.totalElements = parser.getElementCount();
    logger.info(`Parsed ${stats.totalElements} HTML elements`, 'parsing');
    sendProgressUpdate(15, 'parsing', `Parsed ${stats.totalElements} elements`);

    // ==========================================================================
    // STAGE 2: Style Extraction (15-30%)
    // ==========================================================================
    sendProgressUpdate(15, 'extracting-styles', 'Extracting CSS styles...');
    logger.info('Starting style extraction', 'extracting-styles');

    const styleExtractor = new StyleExtractor(logger);
    styleExtractor.extractStyles(parsedTree, html);

    if (shouldCancel) {
      logger.info('Conversion cancelled by user');
      return { success: false, stats, logs: logger.getLogs() };
    }

    logger.info('Style extraction complete', 'extracting-styles');
    sendProgressUpdate(30, 'extracting-styles', 'Styles extracted');

    // ==========================================================================
    // STAGE 3: Node Creation (30-50%)
    // ==========================================================================
    sendProgressUpdate(30, 'creating-nodes', 'Creating Figma nodes...');
    logger.info('Starting Figma node creation', 'creating-nodes');

    const nodeFactory = new NodeFactory(logger, options);
    const rootNode = await nodeFactory.createNodes(parsedTree, (progress) => {
      const scaledProgress = 30 + (progress * 0.2); // 30-50%
      sendProgressUpdate(scaledProgress, 'creating-nodes', 'Creating nodes...');
    });

    if (shouldCancel) {
      logger.info('Conversion cancelled by user');
      // Clean up created nodes
      if (rootNode) rootNode.remove();
      return { success: false, stats, logs: logger.getLogs() };
    }

    stats.nodesCreated = nodeFactory.getNodeCount();
    stats.textNodesCreated = nodeFactory.getTextNodeCount();
    stats.autoLayoutFrames = nodeFactory.getAutoLayoutFrameCount();
    stats.imagesEmbedded = nodeFactory.getImagesEmbedded();
    stats.imagesFailed = nodeFactory.getImagesFailed();

    console.log('📊 Node Creation Summary:', {
      totalNodes: stats.nodesCreated,
      textNodes: stats.textNodesCreated,
      autoLayoutFrames: stats.autoLayoutFrames,
      imagesEmbedded: stats.imagesEmbedded,
      imagesFailed: stats.imagesFailed
    });

    logger.info(`Created ${stats.nodesCreated} Figma nodes`, 'creating-nodes');
    if (stats.autoLayoutFrames > 0) {
      logger.info(`Created ${stats.autoLayoutFrames} Auto Layout frames`, 'creating-nodes');
    }
    if (stats.imagesEmbedded > 0 || stats.imagesFailed > 0) {
      logger.info(`Images: ${stats.imagesEmbedded} embedded, ${stats.imagesFailed} failed`, 'creating-nodes');
    }
    sendProgressUpdate(50, 'creating-nodes', `Created ${stats.nodesCreated} nodes`);

    // ==========================================================================
    // STAGE 4: Style Application (50-75%)
    // ==========================================================================
    sendProgressUpdate(50, 'applying-styles', 'Applying styles to nodes...');
    logger.info('Starting style application', 'applying-styles');

    const styleApplicator = new StyleApplicator(logger, options);
    // Use the node map from NodeFactory for accurate mapping
    await styleApplicator.applyStylesWithMap(nodeFactory.getNodeMap(), (progress) => {
      const scaledProgress = 50 + (progress * 0.25); // 50-75%
      sendProgressUpdate(scaledProgress, 'applying-styles', 'Applying styles...');
    });

    if (shouldCancel) {
      logger.info('Conversion cancelled by user');
      if (rootNode) rootNode.remove();
      return { success: false, stats, logs: logger.getLogs() };
    }

    logger.info('Style application complete', 'applying-styles');
    sendProgressUpdate(75, 'applying-styles', 'Styles applied');

    // ==========================================================================
    // STAGE 5: Layout Conversion (75-90%)
    // ==========================================================================
    // Note: Auto Layout is now applied during node creation
    // This stage is kept for backwards compatibility and future enhancements
    sendProgressUpdate(75, 'converting-layouts', 'Finalizing layouts...');

    if (shouldCancel) {
      logger.info('Conversion cancelled by user');
      if (rootNode) rootNode.remove();
      return { success: false, stats, logs: logger.getLogs() };
    }

    sendProgressUpdate(90, 'converting-layouts', 'Layouts finalized');

    // ==========================================================================
    // STAGE 6: Finalization (90-100%)
    // ==========================================================================
    sendProgressUpdate(90, 'finalizing', 'Finalizing design...');
    logger.info('Finalizing conversion', 'finalizing');

    // Set frame name
    const frameName = fileName
      ? fileName.replace(/\.(html|htm)$/i, '')
      : 'Imported HTML';
    rootNode.name = frameName;

    // Position at center of viewport
    const viewport = figma.viewport.center;
    rootNode.x = viewport.x - rootNode.width / 2;
    rootNode.y = viewport.y - rootNode.height / 2;

    // Add to current page
    figma.currentPage.appendChild(rootNode);

    // Select and zoom to the new frame
    figma.currentPage.selection = [rootNode];
    figma.viewport.scrollAndZoomIntoView([rootNode]);

    // Calculate final stats
    stats.conversionTime = Date.now() - startTime;
    stats.warnings = logger.getWarningCount();
    stats.errors = logger.getErrorCount();

    logger.success(`Conversion complete in ${stats.conversionTime}ms`, 'finalizing');
    sendProgressUpdate(100, 'finalizing', 'Done!');

    // Show success notification
    figma.notify(`Successfully converted HTML to Figma!`, { timeout: 3000 });

    return {
      success: true,
      rootNode,
      stats,
      logs: logger.getLogs()
    };

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    logger?.error(`Conversion failed: ${errorMessage}`);
    stats.errors++;
    stats.conversionTime = Date.now() - startTime;

    return {
      success: false,
      stats,
      logs: logger?.getLogs() || []
    };
  }
}

// =============================================================================
// MESSAGE HANDLING
// =============================================================================

/**
 * Handles messages from the plugin UI.
 *
 * @param message - Message from the UI
 */
async function handleMessage(message: PluginMessage): Promise<void> {
  switch (message.type) {
    case 'convert-html': {
      const convertMsg = message as ConvertHTMLMessage;
      try {
        const result = await convertHTMLToFigma(
          convertMsg.html,
          convertMsg.options,
          convertMsg.fileName
        );

        if (result.success) {
          sendConversionComplete(result.stats);
        } else if (!shouldCancel) {
          sendConversionError('Conversion failed', 'Check the logs for details');
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        sendConversionError(errorMessage);
        figma.notify(`Error: ${errorMessage}`, { error: true });
      }
      break;
    }

    case 'fetch-url': {
      const fetchMsg = message as FetchURLMessage;
      try {
        const html = await fetchHTMLFromURL(fetchMsg.url);

        // Automatically start conversion after fetching
        const result = await convertHTMLToFigma(
          html,
          fetchMsg.options,
          new URL(fetchMsg.url).hostname
        );

        if (result.success) {
          sendConversionComplete(result.stats);
        } else if (!shouldCancel) {
          sendConversionError('Conversion failed', 'Check the logs for details');
        }
      } catch (error) {
        let errorMessage = 'Failed to fetch URL';

        if (error instanceof Error) {
          // Provide user-friendly error messages for common issues
          if (error.message === 'CORS_ERROR') {
            errorMessage = 'Unable to fetch from this URL due to CORS restrictions. The website doesn\'t allow cross-origin requests from Figma.';
            figma.notify('Try uploading the HTML file directly instead', { error: true, timeout: 5000 });
          } else if (error.message === 'NETWORK_ERROR') {
            errorMessage = 'Network error: Unable to reach the URL. Check your internet connection or try a different URL.';
          } else if (error.message === 'TIMEOUT_ERROR') {
            errorMessage = 'Request timed out. The server took too long to respond.';
          } else {
            errorMessage = error.message;
          }
        }

        sendConversionError(errorMessage);
        figma.notify(`Error: ${errorMessage}`, { error: true });
      }
      break;
    }

    case 'cancel-conversion': {
      shouldCancel = true;
      figma.notify('Conversion cancelled');
      break;
    }
  }
}

// =============================================================================
// PLUGIN INITIALIZATION
// =============================================================================

/**
 * Initializes the Figma plugin.
 */
function initPlugin(): void {
  // Show the plugin UI
  figma.showUI(__html__, {
    width: UI_WIDTH,
    height: UI_HEIGHT,
    themeColors: true
  });

  // Set up message handler
  figma.ui.onmessage = handleMessage;
}

// Start the plugin
initPlugin();
