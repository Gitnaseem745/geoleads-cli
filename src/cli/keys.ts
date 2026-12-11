/**
 * Keyboard controls while a run is in progress: p pauses and resumes.
 *
 * Raw mode delivers Ctrl+C as a key instead of a signal, so it is turned back
 * into SIGINT here and the usual save-and-exit runs.
 */

import { togglePause } from '../core/control';
import { flushAllSavers } from '../utils/autosave';

let active = false;

export function enableKeyControls(): void {
  const stdin = process.stdin;
  if (active || !stdin.isTTY || typeof stdin.setRawMode !== 'function') return;
  active = true;

  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  stdin.resume();
  stdin.on('data', (key: string) => {
    if (key === '\u0003') process.emit('SIGINT');
    else if (key === 'p' || key === 'P' || key === ' ') {
      togglePause();
      void flushAllSavers();
    }
  });

  process.on('exit', disableKeyControls);
}

export function disableKeyControls(): void {
  if (!active) return;
  active = false;
  try {
    process.stdin.setRawMode(false);
  } catch { /* stdin already closed */ }
  process.stdin.pause();
}
