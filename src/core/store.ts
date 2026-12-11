/**
 * Files GeoLeads keeps between runs: the lead history (for --new-only) and the
 * state of an unfinished run (for resume).
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Business, JobConfig } from '../types';
import { writeFileAtomic } from '../exporter/excelExport';

/** ~/.geoleads, or GEOLEADS_HOME */
export function geoleadsHome(): string {
  return process.env.GEOLEADS_HOME || path.join(os.homedir(), '.geoleads');
}

/** Businesses seen in earlier runs, by dedupe key. */
export class LeadHistory {
  private readonly seen: Record<string, string>;
  /** Keys known before this run started */
  private readonly before: Set<string>;
  private dirty = false;

  private constructor(private readonly file: string, seen: Record<string, string>) {
    this.seen = seen;
    this.before = new Set(Object.keys(seen));
  }

  static load(file = path.join(geoleadsHome(), 'history.json')): LeadHistory {
    let seen: Record<string, string> = {};
    try {
      seen = JSON.parse(fs.readFileSync(file, 'utf-8')).seen || {};
    } catch { /* first run, or unreadable: start empty */ }
    return new LeadHistory(file, seen);
  }

  get size(): number {
    return this.before.size;
  }

  /** Was this business found by an earlier run? */
  seenBefore(key: string): boolean {
    return this.before.has(key);
  }

  add(key: string): void {
    if (this.seen[key]) return;
    this.seen[key] = new Date().toISOString();
    this.dirty = true;
  }

  async save(): Promise<void> {
    if (!this.dirty) return;
    this.dirty = false;
    await writeFileAtomic(this.file, Buffer.from(JSON.stringify({ version: 1, seen: this.seen })), false);
  }
}

export interface JobState {
  version: 1;
  config: JobConfig;
  createdAt: string;
  updatedAt: string;
  /** Finished searches */
  done: string[];
  /** Leads per search */
  results: Record<string, Business[]>;
  /** Listings already handled per search (kept or skipped) */
  visited: Record<string, string[]>;
}

/** The state file that belongs to an output file: leads.xlsx → leads.geoleads-state.json */
export function stateFileFor(output: string): string {
  const { dir, name } = path.parse(path.resolve(output));
  return path.join(dir, `${name}.geoleads-state.json`);
}

export function readState(file: string): JobState | null {
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf-8')) as JobState;
    return state.version === 1 && state.config ? state : null;
  } catch {
    return null;
  }
}

/** Most recent state file in a folder, for `geoleads resume`. */
export function findLatestState(dir = process.cwd()): string | null {
  const files = fs.readdirSync(dir)
    .filter((f) => f.endsWith('.geoleads-state.json'))
    .map((f) => ({ f: path.join(dir, f), t: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  return files[0]?.f ?? null;
}

export async function writeState(file: string, state: JobState): Promise<void> {
  state.updatedAt = new Date().toISOString();
  await writeFileAtomic(file, Buffer.from(JSON.stringify(state)), false);
}
