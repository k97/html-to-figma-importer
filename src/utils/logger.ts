/**
 * HTML to Figma Importer - Logger Utility
 *
 * Centralized logging system that tracks conversion progress and handles
 * error reporting. Supports different log levels and integrates with
 * the UI's collapsible log panel.
 *
 * @module utils/logger
 */

import type { LogEntry, LogLevel, ConversionStage } from '../types';

/**
 * Callback function type for log entry notifications.
 */
export type LogCallback = (entry: LogEntry) => void;

/**
 * Logger class for centralized conversion logging.
 *
 * Provides methods for logging at different severity levels and
 * tracks warning/error counts for UI display.
 *
 * @example
 * const logger = new Logger((entry) => console.log(entry));
 * logger.info('Starting conversion', 'parsing');
 * logger.warning('Unsupported CSS property: backdrop-filter');
 * logger.error('Failed to parse element');
 */
export class Logger {
  /** All log entries collected during conversion */
  private logs: LogEntry[] = [];

  /** Count of warning-level logs */
  private warningCount = 0;

  /** Count of error-level logs */
  private errorCount = 0;

  /** Callback function called for each log entry */
  private callback: LogCallback;

  /**
   * Creates a new Logger instance.
   *
   * @param callback - Function called for each log entry (typically sends to UI)
   */
  constructor(callback: LogCallback) {
    this.callback = callback;
  }

  /**
   * Creates and records a log entry.
   *
   * @param level - Severity level of the log
   * @param message - Human-readable log message
   * @param stage - Optional conversion stage context
   * @param details - Optional additional details
   * @returns The created log entry
   */
  private log(
    level: LogLevel,
    message: string,
    stage?: ConversionStage,
    details?: string
  ): LogEntry {
    const entry: LogEntry = {
      timestamp: Date.now(),
      level,
      message,
      stage,
      details
    };

    this.logs.push(entry);

    // Update counts
    if (level === 'warning') {
      this.warningCount++;
    } else if (level === 'error') {
      this.errorCount++;
    }

    // Notify callback
    this.callback(entry);

    // Also log to console for debugging
    const consoleMethod = level === 'error' ? 'error' : level === 'warning' ? 'warn' : 'log';
    console[consoleMethod](`[${level.toUpperCase()}] ${message}`, details || '');

    return entry;
  }

  /**
   * Logs an informational message.
   *
   * Use for general progress updates and status information.
   *
   * @param message - The message to log
   * @param stage - Optional conversion stage context
   * @param details - Optional additional details
   * @returns The created log entry
   *
   * @example
   * logger.info('Parsing HTML structure', 'parsing');
   * logger.info('Created 42 nodes', 'creating-nodes');
   */
  info(message: string, stage?: ConversionStage, details?: string): LogEntry {
    return this.log('info', message, stage, details);
  }

  /**
   * Logs a warning message.
   *
   * Use for non-blocking issues that don't stop the conversion
   * but may affect the output quality.
   *
   * @param message - The warning message
   * @param stage - Optional conversion stage context
   * @param details - Optional additional details
   * @returns The created log entry
   *
   * @example
   * logger.warning('Font "CustomFont" not found, using fallback', 'applying-styles');
   * logger.warning('Unsupported CSS property: backdrop-filter');
   */
  warning(message: string, stage?: ConversionStage, details?: string): LogEntry {
    return this.log('warning', message, stage, details);
  }

  /**
   * Logs an error message.
   *
   * Use for critical issues that may significantly affect conversion
   * but don't completely stop the process.
   *
   * @param message - The error message
   * @param stage - Optional conversion stage context
   * @param details - Optional additional details
   * @returns The created log entry
   *
   * @example
   * logger.error('Failed to parse element', 'parsing', 'Invalid HTML structure');
   * logger.error('Style application failed for node');
   */
  error(message: string, stage?: ConversionStage, details?: string): LogEntry {
    return this.log('error', message, stage, details);
  }

  /**
   * Logs a success message.
   *
   * Use for successful completion of stages or the entire conversion.
   *
   * @param message - The success message
   * @param stage - Optional conversion stage context
   * @param details - Optional additional details
   * @returns The created log entry
   *
   * @example
   * logger.success('HTML parsing complete', 'parsing');
   * logger.success('Conversion finished in 1234ms', 'finalizing');
   */
  success(message: string, stage?: ConversionStage, details?: string): LogEntry {
    return this.log('success', message, stage, details);
  }

  /**
   * Gets all collected log entries.
   *
   * @returns Array of all log entries
   */
  getLogs(): LogEntry[] {
    return [...this.logs];
  }

  /**
   * Gets the count of warning-level logs.
   *
   * @returns Number of warnings logged
   */
  getWarningCount(): number {
    return this.warningCount;
  }

  /**
   * Gets the count of error-level logs.
   *
   * @returns Number of errors logged
   */
  getErrorCount(): number {
    return this.errorCount;
  }

  /**
   * Checks if any warnings have been logged.
   *
   * @returns True if there are warnings
   */
  hasWarnings(): boolean {
    return this.warningCount > 0;
  }

  /**
   * Checks if any errors have been logged.
   *
   * @returns True if there are errors
   */
  hasErrors(): boolean {
    return this.errorCount > 0;
  }

  /**
   * Clears all logged entries and resets counts.
   */
  clear(): void {
    this.logs = [];
    this.warningCount = 0;
    this.errorCount = 0;
  }

  /**
   * Gets a summary of the logged entries.
   *
   * @returns Object containing log counts by level
   */
  getSummary(): { info: number; warning: number; error: number; success: number; total: number } {
    const summary = {
      info: 0,
      warning: 0,
      error: 0,
      success: 0,
      total: this.logs.length
    };

    for (const log of this.logs) {
      summary[log.level]++;
    }

    return summary;
  }
}
