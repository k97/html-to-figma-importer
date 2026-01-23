/**
 * HTML to Figma Importer - UI Script
 *
 * Handles all user interactions in the plugin UI including:
 * - Drag & drop file handling
 * - URL input and validation
 * - Progress tracking display
 * - Communication with plugin code
 *
 * @module ui
 */

import type {
  ConversionOptions,
  PluginMessage,
  ProgressUpdateMessage,
  LogEntryMessage,
  ConversionCompleteMessage,
  ConversionErrorMessage,
  LogEntry,
  ConversionStats,
  DEFAULT_CONVERSION_OPTIONS
} from '../types';

// =============================================================================
// DOM ELEMENTS
// =============================================================================

/** Input section elements */
const inputSection = document.getElementById('input-section') as HTMLElement;
const dropZone = document.getElementById('drop-zone') as HTMLElement;
const fileInput = document.getElementById('file-input') as HTMLInputElement;
const urlInput = document.getElementById('url-input') as HTMLInputElement;
const urlError = document.getElementById('url-error') as HTMLElement;
const fetchBtn = document.getElementById('fetch-btn') as HTMLButtonElement;
const convertBtn = document.getElementById('convert-btn') as HTMLButtonElement;

/** Options elements */
const frameSizeSelect = document.getElementById('frame-size') as HTMLSelectElement;
const optAutoLayout = document.getElementById('opt-auto-layout') as HTMLInputElement;
const optFetchImages = document.getElementById('opt-fetch-images') as HTMLInputElement;
const optTextStyles = document.getElementById('opt-text-styles') as HTMLInputElement;
const optComponents = document.getElementById('opt-components') as HTMLInputElement;

/** Progress section elements */
const progressSection = document.getElementById('progress-section') as HTMLElement;
const progressBar = document.getElementById('progress-bar') as HTMLElement;
const progressPercentage = document.getElementById('progress-percentage') as HTMLElement;
const progressStage = document.getElementById('progress-stage') as HTMLElement;
const logPanel = document.getElementById('log-panel') as HTMLDetailsElement;
const logEntries = document.getElementById('log-entries') as HTMLElement;
const logCounts = document.getElementById('log-counts') as HTMLElement;

/** Success section elements */
const successSection = document.getElementById('success-section') as HTMLElement;
const successStats = document.getElementById('success-stats') as HTMLElement;
const newConversionBtn = document.getElementById('new-conversion-btn') as HTMLButtonElement;

/** Cancel button */
const cancelBtn = document.getElementById('cancel-btn') as HTMLButtonElement;

// =============================================================================
// STATE
// =============================================================================

/** Current HTML content ready for conversion */
let currentHTML: string | null = null;

/** Current file name (if loaded from file) */
let currentFileName: string | null = null;

/** Counts for log entries */
let warningCount = 0;
let errorCount = 0;

// =============================================================================
// UTILITY FUNCTIONS
// =============================================================================

/**
 * Validates a URL string.
 *
 * @param url - The URL string to validate
 * @returns True if the URL is valid, false otherwise
 *
 * @example
 * isValidURL('https://example.com'); // true
 * isValidURL('not-a-url'); // false
 */
function isValidURL(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Formats a timestamp as HH:MM:SS.
 *
 * @param timestamp - Unix timestamp in milliseconds
 * @returns Formatted time string
 */
function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

/**
 * Gets the current conversion options from the UI.
 *
 * @returns Current conversion options
 */
function getConversionOptions(): ConversionOptions {
  return {
    enableAutoLayout: optAutoLayout.checked,
    createTextStyles: optTextStyles.checked,
    createComponents: optComponents.checked,
    fetchImages: optFetchImages.checked,
    frameSize: frameSizeSelect.value as 'mobile' | 'tablet' | 'desktop' | 'auto',
    maxDepth: 50,
    includeHidden: false,
    defaultFont: 'Roboto',
    maxConcurrentFetches: 5,
    imageFetchTimeout: 10000
  };
}

/**
 * Updates the convert button state based on current input.
 */
function updateConvertButtonState(): void {
  convertBtn.disabled = currentHTML === null;
}

/**
 * Updates the fetch button state based on URL input.
 */
function updateFetchButtonState(): void {
  const url = urlInput.value.trim();
  fetchBtn.disabled = !isValidURL(url);
}

// =============================================================================
// UI STATE MANAGEMENT
// =============================================================================

/**
 * Shows the input section and hides other sections.
 */
function showInputSection(): void {
  inputSection.hidden = false;
  progressSection.hidden = true;
  successSection.hidden = true;
  resetState();
}

/**
 * Shows the progress section and hides other sections.
 */
function showProgressSection(): void {
  inputSection.hidden = true;
  progressSection.hidden = false;
  successSection.hidden = true;
  resetProgressUI();
}

/**
 * Shows the success section and hides other sections.
 *
 * @param stats - Conversion statistics to display
 */
function showSuccessSection(stats: ConversionStats): void {
  inputSection.hidden = true;
  progressSection.hidden = true;
  successSection.hidden = false;
  displaySuccessStats(stats);
}

/**
 * Resets the UI state.
 */
function resetState(): void {
  currentHTML = null;
  currentFileName = null;
  warningCount = 0;
  errorCount = 0;
  updateConvertButtonState();
  dropZone.classList.remove('has-file');

  // Reset drop zone text
  const dropZoneText = dropZone.querySelector('.drop-zone-text') as HTMLElement;
  const dropZoneSubtext = dropZone.querySelector('.drop-zone-subtext') as HTMLElement;
  if (dropZoneText) dropZoneText.textContent = 'Drag & drop an HTML file here';
  if (dropZoneSubtext) dropZoneSubtext.textContent = 'or click to browse';

  // Remove filename display if exists
  const filenameEl = dropZone.querySelector('.drop-zone-filename');
  if (filenameEl) filenameEl.remove();
}

/**
 * Resets the progress UI.
 */
function resetProgressUI(): void {
  progressBar.style.width = '0%';
  progressPercentage.textContent = '0%';
  progressStage.textContent = 'Initializing...';
  logEntries.innerHTML = '';
  logCounts.innerHTML = '';
  warningCount = 0;
  errorCount = 0;
  logPanel.classList.remove('has-warnings', 'has-errors');
  logPanel.open = false;
}

// =============================================================================
// DRAG & DROP HANDLING
// =============================================================================

/**
 * Handles drag over event on the drop zone.
 *
 * @param event - Drag event
 */
function handleDragOver(event: DragEvent): void {
  event.preventDefault();
  event.stopPropagation();
  dropZone.classList.add('drag-over');
}

/**
 * Handles drag leave event on the drop zone.
 *
 * @param event - Drag event
 */
function handleDragLeave(event: DragEvent): void {
  event.preventDefault();
  event.stopPropagation();
  dropZone.classList.remove('drag-over');
}

/**
 * Handles drop event on the drop zone.
 *
 * @param event - Drop event
 */
function handleDrop(event: DragEvent): void {
  event.preventDefault();
  event.stopPropagation();
  dropZone.classList.remove('drag-over');

  const files = event.dataTransfer?.files;
  if (files && files.length > 0) {
    handleFile(files[0]);
  }
}

/**
 * Handles file selection from the file input.
 *
 * @param event - Change event
 */
function handleFileSelect(event: Event): void {
  const target = event.target as HTMLInputElement;
  const files = target.files;
  if (files && files.length > 0) {
    handleFile(files[0]);
    // Reset the input value so the same file can be selected again
    target.value = '';
  }
}

/**
 * Processes a selected HTML file.
 *
 * @param file - The File object to process
 */
function handleFile(file: File): void {
  // Validate file type
  if (!file.name.endsWith('.html') && !file.name.endsWith('.htm')) {
    showError('Please select an HTML file (.html or .htm)');
    return;
  }

  // Read file content
  const reader = new FileReader();

  reader.onload = (e) => {
    const content = e.target?.result as string;
    if (content) {
      currentHTML = content;
      currentFileName = file.name;
      updateDropZoneWithFile(file.name);
      updateConvertButtonState();
    }
  };

  reader.onerror = () => {
    showError('Failed to read file. Please try again.');
  };

  reader.readAsText(file);
}

/**
 * Updates the drop zone UI to show the loaded file.
 *
 * @param fileName - Name of the loaded file
 */
function updateDropZoneWithFile(fileName: string): void {
  dropZone.classList.add('has-file');

  const dropZoneText = dropZone.querySelector('.drop-zone-text') as HTMLElement;
  const dropZoneSubtext = dropZone.querySelector('.drop-zone-subtext') as HTMLElement;

  if (dropZoneText) dropZoneText.textContent = 'File loaded';
  if (dropZoneSubtext) dropZoneSubtext.textContent = 'Drop another file to replace';

  // Add or update filename display
  let filenameEl = dropZone.querySelector('.drop-zone-filename') as HTMLElement;
  if (!filenameEl) {
    filenameEl = document.createElement('p');
    filenameEl.className = 'drop-zone-filename';
    dropZone.querySelector('.drop-zone-content')?.appendChild(filenameEl);
  }
  filenameEl.textContent = fileName;
}

// =============================================================================
// URL HANDLING
// =============================================================================

/**
 * Handles URL input changes.
 */
function handleURLInput(): void {
  const url = urlInput.value.trim();
  urlError.hidden = true;
  updateFetchButtonState();

  // Clear file state when typing URL
  if (url && currentHTML && currentFileName) {
    currentHTML = null;
    currentFileName = null;
    resetState();
  }
}

/**
 * Handles the fetch button click.
 */
function handleFetchClick(): void {
  const url = urlInput.value.trim();

  if (!isValidURL(url)) {
    showURLError('Please enter a valid URL (http:// or https://)');
    return;
  }

  // Show loading state
  fetchBtn.disabled = true;
  fetchBtn.innerHTML = '<span class="spinner"></span> Fetching...';

  // Send fetch request to plugin
  parent.postMessage({
    pluginMessage: {
      type: 'fetch-url',
      url: url,
      options: getConversionOptions()
    }
  }, '*');
}

/**
 * Resets the fetch button to its default state.
 */
function resetFetchButton(): void {
  const url = urlInput.value.trim();
  fetchBtn.disabled = !isValidURL(url);
  fetchBtn.innerHTML = `FETCH
    <svg class="fetch-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M5 12h14M12 5l7 7-7 7"/>
    </svg>`;
}

/**
 * Shows an error message for the URL input.
 *
 * @param message - Error message to display
 */
function showURLError(message: string): void {
  urlError.textContent = message;
  urlError.hidden = false;
}

/**
 * Shows a generic error notification.
 *
 * @param message - Error message to display
 */
function showError(message: string): void {
  // For now, use the URL error display
  // TODO: Implement proper toast notifications
  showURLError(message);
}

// =============================================================================
// CONVERSION HANDLING
// =============================================================================

/**
 * Starts the conversion process.
 */
function startConversion(): void {
  if (!currentHTML) {
    showError('No HTML content loaded');
    return;
  }

  showProgressSection();

  // Send conversion request to plugin
  parent.postMessage({
    pluginMessage: {
      type: 'convert-html',
      html: currentHTML,
      fileName: currentFileName || undefined,
      options: getConversionOptions()
    }
  }, '*');
}

/**
 * Cancels the current conversion.
 */
function cancelConversion(): void {
  parent.postMessage({
    pluginMessage: {
      type: 'cancel-conversion'
    }
  }, '*');

  showInputSection();
}

// =============================================================================
// PROGRESS TRACKING
// =============================================================================

/**
 * Updates the progress UI.
 *
 * @param progress - Progress percentage (0-100)
 * @param stage - Current conversion stage description
 */
function updateProgress(progress: number, stage: string): void {
  progressBar.style.width = `${progress}%`;
  progressPercentage.textContent = `${Math.round(progress)}%`;
  progressStage.textContent = stage;
}

/**
 * Adds a log entry to the log panel.
 *
 * @param entry - Log entry to add
 */
function addLogEntry(entry: LogEntry): void {
  const entryEl = document.createElement('div');
  entryEl.className = `log-entry ${entry.level}`;

  const timeEl = document.createElement('span');
  timeEl.className = 'log-time';
  timeEl.textContent = formatTime(entry.timestamp);

  const messageEl = document.createElement('span');
  messageEl.className = 'log-message';
  messageEl.textContent = entry.message;
  if (entry.details) {
    messageEl.textContent += ` - ${entry.details}`;
  }

  entryEl.appendChild(timeEl);
  entryEl.appendChild(messageEl);
  logEntries.appendChild(entryEl);

  // Auto-scroll to bottom
  logEntries.scrollTop = logEntries.scrollHeight;

  // Update counts
  if (entry.level === 'warning') {
    warningCount++;
    logPanel.classList.add('has-warnings');
  } else if (entry.level === 'error') {
    errorCount++;
    logPanel.classList.add('has-errors');
  }

  updateLogCounts();

  // Auto-expand on warnings or errors
  if (entry.level === 'warning' || entry.level === 'error') {
    logPanel.open = true;
  }
}

/**
 * Updates the log counts display.
 */
function updateLogCounts(): void {
  let html = '';

  if (warningCount > 0) {
    html += `<span class="log-count warnings">${warningCount} warning${warningCount > 1 ? 's' : ''}</span>`;
  }

  if (errorCount > 0) {
    html += `<span class="log-count errors">${errorCount} error${errorCount > 1 ? 's' : ''}</span>`;
  }

  logCounts.innerHTML = html;
}

// =============================================================================
// SUCCESS DISPLAY
// =============================================================================

/**
 * Displays conversion statistics in the success section.
 *
 * @param stats - Conversion statistics
 */
function displaySuccessStats(stats: ConversionStats): void {
  let imageStatsHTML = '';
  if (stats.imagesEmbedded > 0 || stats.imagesFailed > 0) {
    imageStatsHTML = `
    <div class="stat-item">
      <span class="stat-value">${stats.imagesEmbedded}</span>
      <span class="stat-label">Images Embedded</span>
    </div>`;
  }

  successStats.innerHTML = `
    <div class="stat-item">
      <span class="stat-value">${stats.nodesCreated}</span>
      <span class="stat-label">Nodes Created</span>
    </div>
    <div class="stat-item">
      <span class="stat-value">${stats.textNodesCreated}</span>
      <span class="stat-label">Text Nodes</span>
    </div>
    <div class="stat-item">
      <span class="stat-value">${stats.autoLayoutFrames}</span>
      <span class="stat-label">Auto Layout Frames</span>
    </div>${imageStatsHTML}
    <div class="stat-item">
      <span class="stat-value">${stats.conversionTime}ms</span>
      <span class="stat-label">Conversion Time</span>
    </div>
  `;
}

// =============================================================================
// MESSAGE HANDLING
// =============================================================================

/**
 * Handles messages from the plugin code.
 *
 * @param event - Message event
 */
function handlePluginMessage(event: MessageEvent): void {
  const message = event.data.pluginMessage as PluginMessage;
  if (!message) return;

  switch (message.type) {
    case 'progress-update': {
      const progressMsg = message as ProgressUpdateMessage;
      updateProgress(progressMsg.progress, progressMsg.message);
      break;
    }

    case 'log-entry': {
      const logMsg = message as LogEntryMessage;
      addLogEntry(logMsg.entry);
      break;
    }

    case 'conversion-complete': {
      const completeMsg = message as ConversionCompleteMessage;
      showSuccessSection(completeMsg.stats);
      break;
    }

    case 'conversion-error': {
      const errorMsg = message as ConversionErrorMessage;
      showInputSection();
      showError(errorMsg.error);
      // Reset fetch button state if it was in loading state
      resetFetchButton();
      break;
    }
  }
}

// =============================================================================
// EVENT LISTENERS
// =============================================================================

/**
 * Initializes all event listeners.
 */
function initEventListeners(): void {
  // Drop zone events
  dropZone.addEventListener('dragover', handleDragOver);
  dropZone.addEventListener('dragleave', handleDragLeave);
  dropZone.addEventListener('drop', handleDrop);
  dropZone.addEventListener('click', () => fileInput.click());

  // File input
  fileInput.addEventListener('change', handleFileSelect);

  // URL input
  urlInput.addEventListener('input', handleURLInput);
  urlInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !fetchBtn.disabled) {
      handleFetchClick();
    }
  });

  // Fetch button
  fetchBtn.addEventListener('click', handleFetchClick);

  // Convert button
  convertBtn.addEventListener('click', startConversion);

  // Cancel button
  cancelBtn.addEventListener('click', cancelConversion);

  // New conversion button
  newConversionBtn.addEventListener('click', showInputSection);

  // Plugin messages
  window.addEventListener('message', handlePluginMessage);
}

// =============================================================================
// INITIALIZATION
// =============================================================================

/**
 * Initializes the UI.
 */
function init(): void {
  initEventListeners();
  updateConvertButtonState();
  updateFetchButtonState();
}

// Start the UI when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
