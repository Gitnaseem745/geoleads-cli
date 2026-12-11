/**
 * Continuous saving of results, so that Ctrl+C, a closed terminal or a crash
 * never loses leads that were already scraped.
 */

import logger from './logger';

/** Writes the current results to disk and returns the path written. */
type SaveFn = () => Promise<string>;

/** Savers of the results being collected right now, flushed on exit. */
const activeSavers = new Set<AutoSaver>();
let stopping = false;

/** True once the process has been asked to exit. */
export function isStopping(): boolean {
  return stopping;
}

export class AutoSaver {
  lastSavedPath = '';
  private dirty = false;
  private running: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private delayMs = 0;
  private warned = false;

  constructor(private readonly save: SaveFn) {
    activeSavers.add(this);
  }

  /** Stop flushing this saver on exit (its job is over). */
  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    activeSavers.delete(this);
  }

  /** Call whenever results changed. Saves in the background. */
  markDirty(): void {
    this.dirty = true;
    this.schedule();
  }

  /** Save any unsaved changes now. Rejects if the file cannot be written. */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    while (this.running) await this.running.catch(() => {});
    if (this.dirty) await this.run();
  }

  /** Final save: always writes. Returns the path written. */
  async finish(): Promise<string> {
    this.dirty = true;
    await this.flush();
    return this.lastSavedPath;
  }

  private schedule(): void {
    if (this.timer || this.running) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.run().then(
        () => { if (this.dirty) this.schedule(); },
        (err: Error) => {
          // Retried with the next lead; warn only once to keep the log readable.
          if (!this.warned) logger.warn(`Could not auto-save results: ${err.message}`);
          this.warned = true;
        },
      );
    }, this.delayMs);
  }

  private run(): Promise<void> {
    const running = this.saveOnce().finally(() => { this.running = null; });
    this.running = running;
    return running;
  }

  private async saveOnce(): Promise<void> {
    this.dirty = false;
    const start = Date.now();
    try {
      this.lastSavedPath = await this.save();
    } catch (err) {
      this.dirty = true;
      throw err;
    } finally {
      // Rewriting a big workbook is slow: spend at most ~20% of the time saving.
      this.delayMs = Math.min((Date.now() - start) * 4, 15000);
    }
  }
}

/** Save everything collected so far, then exit. */
export async function saveAndExit(reason: string, exitCode: number): Promise<void> {
  if (stopping) process.exit(exitCode); // second Ctrl+C: do not wait
  stopping = true;
  logger.warn(`${reason} — saving results...`);
  let saved = false;
  for (const saver of activeSavers) {
    try {
      await saver.flush();
      if (saver.lastSavedPath) {
        logger.success(`Results so far saved: ${saver.lastSavedPath}`);
        saved = true;
      }
    } catch (err) {
      logger.error(`Could not save results: ${(err as Error).message}`);
    }
  }
  if (!saved) logger.info('No new results to save.');
  process.exit(exitCode); // Puppeteer kills its Chrome processes on 'exit'
}

/** Install the signal and crash handlers. Call once at startup. */
export function installExitHandlers(): void {
  process.on('SIGINT', () => void saveAndExit('Interrupted', 130));
  process.on('SIGTERM', () => void saveAndExit('Terminated', 143));
  process.on('SIGHUP', () => void saveAndExit('Terminal closed', 129));
  if (process.platform === 'win32') {
    process.on('SIGBREAK', () => void saveAndExit('Interrupted', 130));
  } else {
    // Ctrl+Z: save, then really suspend (resume with `fg`)
    process.on('SIGTSTP', () => {
      const suspend = () => { process.kill(process.pid, 'SIGSTOP'); };
      Promise.allSettled([...activeSavers].map((s) => s.flush())).then(suspend);
    });
  }
  process.on('uncaughtException', (err) => void saveAndExit(`Unexpected error: ${err.message}`, 1));
  process.on('unhandledRejection', (err) => void saveAndExit(`Unexpected error: ${(err as Error)?.message ?? err}`, 1));
}

/** Save all pending results now (used when pausing). */
export async function flushAllSavers(): Promise<void> {
  await Promise.allSettled([...activeSavers].map((s) => s.flush()));
}
