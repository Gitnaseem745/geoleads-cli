/**
 * Browser discovery and launch.
 *
 * GeoLeads does not rely on npm install scripts to provide Chrome (npm may block
 * them, or the download may fail). Instead, the first run looks for a browser that
 * really launches, and downloads Chrome when the machine has none:
 *
 *   1. --chrome-path flag (used exclusively when given)
 *   2. GEOLEADS_CHROME_PATH / PUPPETEER_EXECUTABLE_PATH / CHROME_PATH
 *   3. Chrome for Testing in the Puppeteer cache (version matching our Puppeteer)
 *   4. Installed Chrome, Edge, Brave or Chromium
 *   5. Any other Chrome version in the Puppeteer cache
 *   6. Automatic download of Chrome for Testing
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import * as puppeteerCore from 'puppeteer-core';
import type { Browser } from 'puppeteer-core';
import { addExtra } from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import {
  Browser as BrowserName,
  Cache,
  computeExecutablePath,
  detectBrowserPlatform,
  getInstalledBrowsers,
  install,
} from '@puppeteer/browsers';
import logger from '../utils/logger';

const puppeteer = addExtra(puppeteerCore as any);
puppeteer.use(StealthPlugin());

/** Chrome version puppeteer-core is tested with: PUPPETEER_REVISIONS.chrome. Update together. */
const CHROME_BUILD = '131.0.6778.204';
const CACHE_DIR = process.env.PUPPETEER_CACHE_DIR || path.join(os.homedir(), '.cache', 'puppeteer');
const GUIDE_URL = 'https://github.com/Gitnaseem745/geoleads-cli#chrome-browser-errors';

/** No usable browser could be found, downloaded or started. */
export class BrowserNotFoundError extends Error {}

interface Candidate {
  label: string;
  path: string;
}

/** Executable that has been proven to launch in this run. */
let workingBrowser: string | undefined;

interface LaunchConfig {
  headful?: boolean;
  width?: number;
  height?: number;
}

async function launchPath(executablePath: string, { headful = false, width = 1280, height = 800 }: LaunchConfig): Promise<Browser> {
  return await puppeteer.launch({
    executablePath,
    headless: !headful,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage', // Docker's default /dev/shm is too small for Chrome
      '--disable-blink-features=AutomationControlled',
      `--window-size=${width},${height}`,
    ],
    defaultViewport: { width, height },
    // A stuck page fails after 45 s instead of the default 3 minutes
    protocolTimeout: 45000,
    // Puppeteer's own handlers exit immediately; ours save the results first.
    handleSIGINT: false,
    handleSIGTERM: false,
    handleSIGHUP: false,
  }) as unknown as Browser;
}

/** Launch the browser selected by ensureBrowser(). */
export async function launchBrowser(config: LaunchConfig): Promise<Browser> {
  return launchPath(workingBrowser ?? await ensureBrowser(), config);
}

/**
 * Find a browser that actually starts, downloading Chrome if there is none.
 * @throws BrowserNotFoundError with instructions when every option fails.
 */
export async function ensureBrowser(explicitPath?: string): Promise<string> {
  if (workingBrowser) return workingBrowser;
  const failures: string[] = [];

  const attempt = async (candidate: Candidate): Promise<boolean> => {
    try {
      const browser = await launchPath(candidate.path, {});
      await browser.close().catch(() => {});
      workingBrowser = candidate.path;
      logger.info(`Using browser: ${candidate.label} (${candidate.path})`);
      return true;
    } catch (err) {
      failures.push(`${candidate.label} (${candidate.path}): ${firstLines((err as Error).message)}`);
      return false;
    }
  };

  if (explicitPath) {
    const candidate = { label: '--chrome-path', path: path.resolve(explicitPath) };
    if (!isFile(candidate.path)) {
      throw new BrowserNotFoundError(`--chrome-path does not point to a file: ${candidate.path}`);
    }
    if (await attempt(candidate)) return candidate.path;
    throw new BrowserNotFoundError(helpMessage(failures));
  }

  const seen = new Set<string>();
  for (const candidate of await findCandidates()) {
    if (seen.has(candidate.path)) continue;
    seen.add(candidate.path);
    if (await attempt(candidate)) return candidate.path;
    logger.warn(`${candidate.label} could not be started, trying another browser...`);
  }

  try {
    // If the cached copy was already tried it is corrupt: download it again.
    const alreadyCached = [...seen].some((p) => p.includes(CHROME_BUILD));
    const downloaded = await downloadChrome(alreadyCached);
    if (await attempt({ label: 'Downloaded Chrome', path: downloaded })) return downloaded;
  } catch (err) {
    failures.push(`Automatic download: ${firstLines((err as Error).message)}`);
  }

  throw new BrowserNotFoundError(helpMessage(failures));
}

/**
 * Download Chrome for Testing into the Puppeteer cache.
 * @param force - replace an existing (possibly corrupt) copy
 */
export async function downloadChrome(force = false): Promise<string> {
  const platform = detectBrowserPlatform();
  if (!platform) throw new Error(`no Chrome build exists for ${process.platform}/${process.arch}`);
  if (process.platform === 'linux' && process.arch !== 'x64') {
    throw new Error(`no Chrome build exists for Linux/${process.arch}; install Chromium with your package manager`);
  }

  const target = { cacheDir: CACHE_DIR, browser: BrowserName.CHROME, buildId: CHROME_BUILD, platform };
  const executable = computeExecutablePath(target);
  if (!force && isFile(executable)) return executable;

  // An interrupted download leaves a folder without an executable (or a truncated
  // archive) that would make every later install fail, so clear leftovers first.
  fs.rmSync(new Cache(CACHE_DIR).installationDir(BrowserName.CHROME, platform, CHROME_BUILD), { recursive: true, force: true });
  const browserRoot = path.join(CACHE_DIR, BrowserName.CHROME);
  if (fs.existsSync(browserRoot)) {
    for (const file of fs.readdirSync(browserRoot)) {
      if (file.startsWith(`${CHROME_BUILD}-`)) fs.rmSync(path.join(browserRoot, file), { force: true });
    }
  }

  logger.info(`Downloading Chrome ${CHROME_BUILD} (one-time setup, about 150 MB)...`);
  let lastPct = -1;
  try {
    await install({
      ...target,
      baseUrl: process.env.PUPPETEER_CHROME_DOWNLOAD_BASE_URL, // mirror, for blocked networks
      downloadProgressCallback: (done, total) => {
        const pct = total ? Math.floor((done / total) * 100) : 0;
        if (pct !== lastPct) {
          lastPct = pct;
          logger.status(`Downloading Chrome... ${pct}%`);
        }
      },
    });
  } catch (err) {
    logger.statusFail('Chrome download failed.');
    throw err;
  }
  logger.statusDone(`Chrome installed in ${CACHE_DIR}`);
  return executable;
}

async function findCandidates(): Promise<Candidate[]> {
  const found: Candidate[] = [];
  const add = (label: string, file: string | undefined) => {
    if (file && isFile(file)) found.push({ label, path: file });
  };

  for (const name of ['GEOLEADS_CHROME_PATH', 'PUPPETEER_EXECUTABLE_PATH', 'CHROME_PATH']) {
    const value = process.env[name];
    if (value && !isFile(value)) logger.warn(`${name} points to a missing file, ignoring it: ${value}`);
    add(name, value);
  }

  const cached = await getInstalledBrowsers({ cacheDir: CACHE_DIR }).catch(() => []);
  const cachedChrome = cached.filter((b) => b.browser === BrowserName.CHROME);
  for (const b of cachedChrome) {
    if (b.buildId === CHROME_BUILD) add('Chrome for Testing', b.executablePath);
  }

  for (const c of systemBrowsers()) add(c.label, c.path);
  for (const b of cachedChrome) add(`Chrome for Testing ${b.buildId}`, b.executablePath);

  return found;
}

/** Usual install locations, in order of preference. Not checked for existence. */
function systemBrowsers(): Candidate[] {
  const { env } = process;

  if (process.platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter((r): r is string => !!r);
    const apps = [
      ['Google Chrome', 'Google/Chrome/Application/chrome.exe'],
      ['Microsoft Edge', 'Microsoft/Edge/Application/msedge.exe'],
      ['Brave', 'BraveSoftware/Brave-Browser/Application/brave.exe'],
      ['Chromium', 'Chromium/Application/chrome.exe'],
    ];
    return apps.flatMap(([label, rel]) => roots.map((root) => ({ label, path: path.join(root, rel) })));
  }

  if (process.platform === 'darwin') {
    const apps = ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium'];
    return apps.flatMap((app) =>
      ['/Applications', path.join(os.homedir(), 'Applications')].map((root) => ({
        label: app,
        path: path.join(root, `${app}.app`, 'Contents', 'MacOS', app),
      })),
    );
  }

  const commands = [
    'google-chrome-stable', 'google-chrome', 'microsoft-edge-stable', 'microsoft-edge',
    'brave-browser', 'chromium', 'chromium-browser',
  ];
  const dirs = [...(env.PATH || '').split(path.delimiter).filter(Boolean), '/usr/bin', '/usr/local/bin', '/snap/bin'];
  return commands.flatMap((cmd) => dirs.map((dir) => ({ label: cmd, path: path.join(dir, cmd) })));
}

function isFile(file: string): boolean {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Puppeteer launch errors are long; keep the part that names the cause. */
function firstLines(message: string): string {
  return message.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' ').slice(0, 300);
}

function helpMessage(failures: string[]): string {
  const lines = ['No working Chrome / Chromium browser was found.'];
  for (const f of failures) lines.push(`  - ${f}`);
  lines.push('', 'How to fix it (try in this order):');
  lines.push('  1. Run:  geoleads --install-browser');
  lines.push('  2. Install Google Chrome from https://www.google.com/chrome/ and run again');
  lines.push('  3. Point to your browser:  geoleads "your query" --chrome-path="/path/to/chrome"');
  if (failures.some((f) => f.includes('shared libraries'))) {
    lines.push('  Linux: system libraries are missing. On Debian/Ubuntu, installing the Chrome .deb adds them.');
  }
  lines.push('', `Full guide: ${GUIDE_URL}`);
  return lines.join('\n');
}
