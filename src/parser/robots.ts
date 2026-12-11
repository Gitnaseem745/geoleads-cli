/**
 * Minimal robots.txt support, so GeoLeads only visits pages a website allows.
 */

export const USER_AGENT_TOKEN = 'geoleads';

interface Rule {
  allow: boolean;
  path: string;
}

/** Rules that apply to us: our own group if present, else the "*" group. */
export function parseRobots(text: string, agent = USER_AGENT_TOKEN): Rule[] {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let current: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim();
    const sep = line.indexOf(':');
    if (sep < 0) continue;
    const field = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();

    if (field === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((field === 'allow' || field === 'disallow') && current) {
      lastWasAgent = false;
      if (value) current.rules.push({ allow: field === 'allow', path: value });
    } else {
      lastWasAgent = false;
    }
  }

  const own = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.toLowerCase().includes(a)));
  const chosen = own.length ? own : groups.filter((g) => g.agents.includes('*'));
  return chosen.flatMap((g) => g.rules);
}

function ruleMatches(rulePath: string, path: string): boolean {
  const anchored = rulePath.endsWith('$');
  const pattern = rulePath
    .replace(/\$$/, '')
    .replace(/[.+?^{}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  return new RegExp('^' + pattern + (anchored ? '$' : '')).test(path);
}

/** Longest matching rule wins; Allow wins ties. */
export function isAllowed(rules: Rule[], path: string): boolean {
  let best: Rule | null = null;
  for (const rule of rules) {
    if (!ruleMatches(rule.path, path)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule;
  }
  return best ? best.allow : true;
}

const cache = new Map<string, Promise<Rule[]>>();

/** Fetch and cache a site's robots.txt rules. Unreachable robots.txt allows everything. */
export function getRobotsRules(origin: string): Promise<Rule[]> {
  let rules = cache.get(origin);
  if (!rules) {
    rules = (async () => {
      try {
        const res = await fetch(`${origin}/robots.txt`, {
          signal: AbortSignal.timeout(6000),
          headers: { 'User-Agent': `Mozilla/5.0 (compatible; ${USER_AGENT_TOKEN})` },
        });
        if (!res.ok) return [];
        return parseRobots((await res.text()).slice(0, 500_000));
      } catch {
        return [];
      }
    })();
    cache.set(origin, rules);
  }
  return rules;
}

/** May GeoLeads visit this URL? */
export async function robotsAllows(url: string): Promise<boolean> {
  try {
    const { origin, pathname, search } = new URL(url);
    return isAllowed(await getRobotsRules(origin), pathname + search);
  } catch {
    return true;
  }
}
