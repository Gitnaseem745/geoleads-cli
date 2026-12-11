/**
 * `geoleads init`: a few questions, then a ready-made command (and the option
 * to run it right away). Meant for first-time users.
 */

import { spawn } from 'child_process';
import readline from 'readline';
import logger from '../utils/logger';
import { availableLists } from '../utils/validators';

function quote(arg: string): string {
  return /^[\w@./:-]+$/.test(arg) ? arg : `"${arg.replace(/"/g, '\\"')}"`;
}

export async function runInit(): Promise<void> {
  logger.banner();
  logger.section('Quick setup — press Enter to accept the [default]');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
  // Reading lines in order also works when answers are piped in
  const answers = rl[Symbol.asyncIterator]();
  const ask = async (question: string, fallback = ''): Promise<string> => {
    process.stdout.write(`  ${question}${fallback ? ` [${fallback}]` : ''}: `);
    const next = await answers.next();
    if (!process.stdin.isTTY) process.stdout.write('\n');
    return (next.done ? '' : String(next.value)).trim() || fallback;
  };

  const what = await ask('What kind of business are you looking for? (e.g. dentists, cafes, gyms)', 'dentists');
  const lists = availableLists();
  const where = await ask(`Where? A city, or a built-in list (${lists.slice(0, 3).map((l) => '@' + l).join(', ')}...)`, 'Jaipur');
  const limit = await ask('How many businesses per city? (1-120)', '20');
  const sells = await ask('What do you sell? 1 = anything, 2 = websites, 3 = SEO, 4 = social media', '1');
  const emails = await ask('Find emails on their websites? Slower. (y/n)', 'y');
  const format = await ask('File type: xlsx, csv or json', 'xlsx');

  const args: string[] = [];
  if (where.startsWith('@')) args.push(`${what} in [city]`, '-p', where, '-c', '2');
  else args.push(`${what} in ${where}`);
  args.push('-l', String(Math.max(1, Math.min(120, parseInt(limit, 10) || 20))));
  const preset = { 2: 'web-design', 3: 'seo', 4: 'social-media' }[sells as '2' | '3' | '4'];
  if (preset) args.push('--score', preset);
  if (preset === 'web-design') args.push('--no-website');
  if (!/^y/i.test(emails)) args.push('--skip-emails');
  const slug = what.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '') || 'leads';
  args.push('-o', `${slug}.${['csv', 'json'].includes(format) ? format : 'xlsx'}`);

  logger.out();
  logger.out('  Your command:');
  logger.out(`\n    geoleads ${args.map(quote).join(' ')}\n`);
  const run = await ask('Run it now? (y/n)', 'y');
  rl.close();
  if (!/^y/i.test(run)) return;

  const child = spawn(process.execPath, [process.argv[1], ...args], { stdio: 'inherit' });
  await new Promise<void>((resolve) => child.on('exit', (code) => {
    process.exitCode = code ?? 0;
    resolve();
  }));
}
