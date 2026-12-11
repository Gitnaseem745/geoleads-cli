/**
 * Pause/resume and time-remaining estimates.
 */

import logger from '../utils/logger';

let paused = false;
let waiters: (() => void)[] = [];
const pauseListeners = new Set<(paused: boolean) => void>();

export function isPaused(): boolean {
  return paused;
}

export function setPaused(value: boolean): void {
  if (paused === value) return;
  paused = value;
  if (paused) {
    logger.warn('Paused — results so far are saved. Press p to resume.');
  } else {
    logger.info('Resumed.');
    const resume = waiters;
    waiters = [];
    resume.forEach((fn) => fn());
  }
  pauseListeners.forEach((fn) => fn(paused));
}

export function togglePause(): void {
  setPaused(!paused);
}

export function onPauseChange(fn: (paused: boolean) => void): () => void {
  pauseListeners.add(fn);
  return () => pauseListeners.delete(fn);
}

/** Wait here while paused. Called between listings. */
export function waitIfPaused(): Promise<void> {
  return paused ? new Promise((resolve) => waiters.push(resolve)) : Promise.resolve();
}

/** Estimates time left from the average time per finished item. */
export class Eta {
  private readonly start = Date.now();
  private pausedMs = 0;
  private pausedAt = 0;
  private unsubscribe: () => void;

  constructor(private readonly total: number) {
    this.unsubscribe = onPauseChange((p) => {
      if (p) this.pausedAt = Date.now();
      else if (this.pausedAt) this.pausedMs += Date.now() - this.pausedAt;
    });
  }

  /** "~4m 10s left", or '' while there is too little data. */
  remaining(done: number): string {
    if (done <= 0 || done >= this.total) return '';
    const elapsed = Date.now() - this.start - this.pausedMs;
    const left = (elapsed / done) * (this.total - done);
    return `~${logger.formatMs(Math.round(left / 1000) * 1000)} left`;
  }

  dispose(): void {
    this.unsubscribe();
  }
}
