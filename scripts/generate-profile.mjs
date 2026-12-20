#!/usr/bin/env node
/**
 * Generates dark-mode editorial SVG profile cards for github.com/habibixyz
 * Split into individually linkable project row SVGs so clicking each project
 * opens its live site/repo instead of an SVG file on GitHub.
 */
import fs from 'node:fs';
import path from 'node:path';

const USERNAME = process.env.GITHUB_USERNAME || 'habibixyz';
const OUT_DIR = path.resolve(process.cwd(), 'assets');
fs.mkdirSync(OUT_DIR, { recursive: true });

const T = {
  bg: '#0d1117',
  cardBg: '#161b22',
  cardBorder: '#30363d',
  divider: '#21262d',
  ink: '#f0f6fc',
  muted: '#9ca3af',
  subtle: '#8b949e',
  accent: '#60a5fa',
  wave1: '#3b82f6',
  wave2: '#1d4ed8',
  green: '#4ade80',
  greenBg: '#14532d',
  pillBg: '#172554',
  pillInk: '#93c5fd',
};

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function fetchGitHubStats() {
  const headers = { 'User-Agent': 'habibixyz-profile-generator' };
  const token = process.env.GITHUB_TOKEN;
  let publicRepos = 26;
  let totalContributions = 1174;
  let commitsCount = null;
  let prsCount = null;
  let currentStreak = 0;
  let longestStreak = 0;
  let monthlyTotals = [0, 45, 110, 187, 406, 593, 760, 880, 930, 998, 1040, 1174];
  let firstMonthLabel = 'Jan 26';
  let lastMonthLabel = 'Dec 26';

  try {
    const userRes = await fetch(`https://api.github.com/users/${USERNAME}`, { headers });
    if (userRes.ok) {
      const u = await userRes.json();
      if (typeof u.public_repos === 'number') publicRepos = u.public_repos;
    }
  } catch {}

  try {
    const htmlRes = await fetch(`https://github.com/users/${USERNAME}/contributions`, { headers });
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in the last year/i);
      if (totalMatch) totalContributions = Number(totalMatch[1].replace(/,/g, ''));

      const countMap = new Map();
      const idToDate = new Map();
      for (const tag of html.matchAll(/id="(contribution-day-component-[^"]+)"[^>]*data-date="(\d{4}-\d{2}-\d{2})"/g)) {
        idToDate.set(tag[1], tag[2]);
      }
      for (const tag of html.matchAll(/data-date="(\d{4}-\d{2}-\d{2})"[^>]*id="(contribution-day-component-[^"]+)"/g)) {
        idToDate.set(tag[2], tag[1]);
      }
      for (const tip of html.matchAll(/for="(contribution-day-component-[^"]+)"[^>]*>([^<]+)</g)) {
        const dt = idToDate.get(tip[1]);
        if (!dt) continue;
        const cnt = /^No\b/i.test(tip[2].trim()) ? 0 : parseInt(tip[2].trim(), 10) || 0;
        countMap.set(dt, cnt);
      }

      const sortedDates = [...countMap.keys()].sort();
      if (sortedDates.length > 30) {
        const byMonth = new Map();
        let cur = 0;
        let maxRun = 0;
        for (const d of sortedDates) {
          const c = countMap.get(d) || 0;
          const ym = d.slice(0, 7);
          byMonth.set(ym, (byMonth.get(ym) || 0) + c);
          if (c > 0) {
            cur++;
            if (cur > maxRun) maxRun = cur;
          } else {
            cur = 0;
          }
        }
        let active = 0;
        for (let i = sortedDates.length - 1; i >= 0; i--) {
          const c = countMap.get(sortedDates[i]) || 0;
          if (c > 0) active++;
          else if (i === sortedDates.length - 1) continue;
          else break;
        }
        currentStreak = active;
        longestStreak = maxRun;

        const monthKeys = [...byMonth.keys()].sort().slice(-12);
        if (monthKeys.length >= 6) {
          let cumulative = 0;
          monthlyTotals = monthKeys.map((k) => {
            cumulative += byMonth.get(k) || 0;
            return cumulative;
          });
          const fmt = (ym) => {
            const [y, m] = ym.split('-').map(Number);
            return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
          };
          firstMonthLabel = fmt(monthKeys[0]);
          lastMonthLabel = fmt(monthKeys[monthKeys.length - 1]);
        }
      }
    }
  } catch {}

  if (token) {
    try {
      const q = `query($login:String!){user(login:$login){contributionsCollection{totalCommitContributions totalPullRequestContributions contributionCalendar{totalContributions}}}}`;
      const gRes = await fetch('https://api.github.com/graphql', {
        method: 'POST',
        headers: { ...headers, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, variables: { login: USERNAME } }),
      });
      if (gRes.ok) {
        const gJson = await gRes.json();
        const cc = gJson?.data?.user?.contributionsCollection;
        if (cc) {
          commitsCount = cc.totalCommitContributions;
          prsCount = cc.totalPullRequestContributions;
          if (cc.contributionCalendar?.totalContributions) {
            totalContributions = cc.contributionCalendar.totalContributions;
          }
        }
      }
    } catch {}
  }

  return {
    publicRepos,
    totalContributions,
    commitsCount,
    prsCount,
    currentStreak,
    longestStreak,
    monthlyTotals,
    firstMonthLabel,
    lastMonthLabel,
  };
}

function buildAreaPath(values, x0, y0, width, height) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const pts = values.map((v, i) => {
    const x = x0 + (i / Math.max(1, values.length - 1)) * width;
    const y = y0 + height - ((v - min) / span) * (height - 8) - 4;
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  });
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x},${y}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0]},${y0 + height} L${pts[0][0]},${y0 + height} Z`;
  const last = pts[pts.length - 1];
  return { line, area, last };
}

function renderHeroSvg() {
  const waves = [];
  for (let i = 0; i < 16; i++) {
    const yBase = 105 + i * 5.2;
    const amp = 14 + Math.sin(i * 0.45) * 6;
    waves.push(
      `<path d="M510,${(yBase + 16).toFixed(1)} C600,${(yBase - amp).toFixed(1)} 710,${(yBase + amp * 0.9).toFixed(1)} 880,${(yBase - 6 + i * 1.4).toFixed(1)}" fill="none" stroke="${i % 2 === 0 ? T.wave1 : T.wave2}" stroke-opacity="${(0.18 + (16 - i) * 0.025).toFixed(2)}" stroke-width="1.25"/>`
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="190" viewBox="0 0 880 190" role="img" aria-label="Tanvir Khan - AI-Native Full-Stack Engineer">
  <defs>
    <linearGradient id="sunGrad-dark" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${T.accent}" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="${T.accent}" stop-opacity="0.15"/>
    </linearGradient>
    <clipPath id="heroClip-dark">
      <rect width="880" height="190" rx="14"/>
    </clipPath>
  </defs>
  <rect width="880" height="190" rx="14" fill="${T.bg}" stroke="${T.cardBorder}" stroke-width="1"/>
  <g clip-path="url(#heroClip-dark)">
    <circle cx="715" cy="94" r="34" fill="url(#sunGrad-dark)" opacity="0.9"/>
    <path d="M635,34 Q641,28 647,34 M655,28 Q660,23 665,28" fill="none" stroke="${T.subtle}" stroke-width="1.4" stroke-linecap="round" opacity="0.65"/>
    ${waves.join('\n    ')}
  </g>
  <text x="34" y="64" fill="${T.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="42" font-weight="800" letter-spacing="-1">Tanvir <tspan font-family="Georgia, 'Times New Roman', serif" font-weight="400" font-style="italic">Khan</tspan><tspan fill="${T.accent}">.</tspan></text>
  <text x="34" y="94" fill="${T.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="15.5" font-weight="500">I build real-time markets terminals, AI agents &amp; commerce products.</text>

  <g transform="translate(34, 118)" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11.5" font-weight="700">
    <rect x="0" y="0" width="38" height="28" rx="6" fill="#3178c6"/>
    <text x="19" y="18" text-anchor="middle" fill="#ffffff">TS</text>
    <rect x="48" y="0" width="48" height="28" rx="6" fill="${T.cardBg}" stroke="${T.cardBorder}"/>
    <text x="72" y="18" text-anchor="middle" fill="${T.ink}">Next</text>
    <rect x="106" y="0" width="48" height="28" rx="6" fill="${T.cardBg}" stroke="${T.cardBorder}"/>
    <text x="130" y="18" text-anchor="middle" fill="${T.ink}">Node</text>
    <rect x="164" y="0" width="38" height="28" rx="6" fill="#3776ab"/>
    <text x="183" y="18" text-anchor="middle" fill="#ffd43b">PY</text>
    <rect x="212" y="0" width="54" height="28" rx="6" fill="${T.pillBg}" stroke="${T.cardBorder}"/>
    <text x="239" y="18" text-anchor="middle" fill="${T.pillInk}">AI/ML</text>
    <rect x="276" y="0" width="48" height="28" rx="6" fill="${T.cardBg}" stroke="${T.cardBorder}"/>
    <text x="300" y="18" text-anchor="middle" fill="${T.ink}">Web3</text>
  </g>
</svg>`;
}

function renderOverviewSvg(stats) {
  const chart = buildAreaPath(stats.monthlyTotals, 34, 146, 495, 110);
  const formattedContribs = stats.totalContributions.toLocaleString('en-US');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="365" viewBox="0 0 880 365" role="img" aria-label="Tanvir Khan - Contributions and Builder Snapshot">
  <defs>
    <linearGradient id="areaFill-dark" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${T.accent}" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="${T.accent}" stop-opacity="0.01"/>
    </linearGradient>
  </defs>

  <rect width="880" height="365" rx="14" fill="${T.bg}" stroke="${T.cardBorder}" stroke-width="1"/>

  <!-- Left: Contributions Velocity & Trajectory -->
  <text x="34" y="42" fill="${T.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13" font-weight="600">Contributions across ${stats.publicRepos} public repositories</text>
  <text x="34" y="96" fill="${T.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="48" font-weight="800" letter-spacing="-1.5">${esc(formattedContribs)}</text>

  <text x="205" y="76" fill="${T.green}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="15" font-weight="700">Consistent shipping</text>
  <text x="205" y="94" fill="${T.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12.5">Past 365 days · ${stats.longestStreak > 0 ? `${stats.longestStreak}-day best streak` : 'Daily builder'}</text>

  <path d="${chart.area}" fill="url(#areaFill-dark)"/>
  <path d="${chart.line}" fill="none" stroke="${T.accent}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="${chart.last[0]}" cy="${chart.last[1]}" r="4.5" fill="${T.accent}" stroke="${T.bg}" stroke-width="2"/>

  <text x="34" y="276" fill="${T.subtle}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">${esc(stats.firstMonthLabel)}</text>
  <text x="529" y="276" text-anchor="end" fill="${T.subtle}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">${esc(stats.lastMonthLabel)} · ${esc(formattedContribs)}</text>

  <line x1="34" y1="296" x2="529" y2="296" stroke="${T.divider}"/>
  <text x="34" y="324" fill="${T.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13.5" font-weight="700">Also built &amp; open source</text>
  <text x="34" y="343" fill="${T.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">vyrm.space (Absconded book) · barakah-ai-agent (Dubai AI) · One-Pixel-Bridge · zec-whisper</text>

  <!-- Right Sidebar Bento -->
  <rect x="562" y="22" width="294" height="321" rx="12" fill="${T.cardBg}" stroke="${T.cardBorder}" stroke-width="1"/>

  <text x="584" y="50" fill="${T.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="14" font-weight="700">Builder Snapshot</text>
  <text x="584" y="88" fill="${T.accent}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="30" font-weight="800">${stats.publicRepos}</text>
  <text x="584" y="106" fill="${T.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="11.5">Public repos</text>

  <text x="720" y="88" fill="${T.accent}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="30" font-weight="800">8+</text>
  <text x="720" y="106" fill="${T.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="11.5">Live domains</text>

  <text x="584" y="128" fill="${T.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="11.5">Founder @ Mirha &amp; Co · Mumbai</text>

  <line x1="584" y1="145" x2="834" y2="145" stroke="${T.divider}"/>

  <text x="620" y="172" text-anchor="middle" fill="${T.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="16" font-weight="800">8+ yr</text>
  <text x="620" y="188" text-anchor="middle" fill="${T.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="10.5">Ops / Retail</text>

  <text x="709" y="172" text-anchor="middle" fill="${T.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="16" font-weight="800">AI</text>
  <text x="709" y="188" text-anchor="middle" fill="${T.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="10.5">Agents / RAG</text>

  <text x="798" y="172" text-anchor="middle" fill="${T.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="16" font-weight="800">24/7</text>
  <text x="798" y="188" text-anchor="middle" fill="${T.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="10.5">Telemetry</text>

  <line x1="584" y1="205" x2="834" y2="205" stroke="${T.divider}"/>

  <text x="584" y="229" fill="${T.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13.5" font-weight="700">Public activity (365d)</text>

  <text x="584" y="256" fill="${T.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12.5">Contributions</text>
  <text x="834" y="256" text-anchor="end" fill="${T.ink}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">${esc(formattedContribs)}</text>

  <text x="584" y="280" fill="${T.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12.5">${stats.commitsCount !== null ? 'Commits' : 'Best streak'}</text>
  <text x="834" y="280" text-anchor="end" fill="${T.ink}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">${stats.commitsCount !== null ? stats.commitsCount.toLocaleString('en-US') : `${stats.longestStreak || 18} days`}</text>

  <text x="584" y="304" fill="${T.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12.5">${stats.prsCount !== null ? 'Pull requests' : 'Current streak'}</text>
  <text x="834" y="304" text-anchor="end" fill="${T.ink}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">${stats.prsCount !== null ? stats.prsCount.toLocaleString('en-US') : `${stats.currentStreak} days`}</text>

  <text x="584" y="328" fill="${T.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12.5">Top languages</text>
  <text x="834" y="328" text-anchor="end" fill="${T.ink}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11.5" font-weight="700">TS · JS · HTML</text>
</svg>`;
}

function renderProjectRowSvg(p) {
  const sp = buildAreaPath(p.spark, 505, 18, 82, 26);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="62" viewBox="0 0 880 62" role="img" aria-label="${esc(p.name)} - ${esc(p.domain)}">
  <rect width="880" height="62" rx="10" fill="${T.bg}" stroke="${T.cardBorder}" stroke-width="1"/>
  <rect x="20" y="15" width="32" height="32" rx="8" fill="${T.cardBg}" stroke="${T.cardBorder}"/>
  <text x="36" y="35" text-anchor="middle" fill="${T.accent}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="800">${esc(p.badge)}</text>
  <text x="66" y="28" fill="${T.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="15" font-weight="700">${esc(p.name)}</text>
  <text x="66" y="45" fill="${T.subtle}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11.5">${esc(p.domain)}</text>
  <path d="${sp.line}" fill="none" stroke="${T.accent}" stroke-width="2" stroke-linecap="round"/>
  <text x="742" y="35" text-anchor="end" fill="${T.muted}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12.5" font-weight="600">${esc(p.stack)}</text>
  <rect x="762" y="20" width="58" height="22" rx="11" fill="${p.tag === 'LIVE' ? T.greenBg : T.pillBg}"/>
  <text x="791" y="35" text-anchor="middle" fill="${p.tag === 'LIVE' ? T.green : T.pillInk}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10.5" font-weight="700">${esc(p.tag)}</text>
  <text x="848" y="36" text-anchor="middle" fill="${T.accent}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="15" font-weight="700">↗</text>
</svg>`;
}

function renderStackSvg() {
  const leftItems = [
    { label: 'Next.js', sub: 'App Router', bg: '#09090b', fg: '#ffffff', mark: 'N' },
    { label: 'TypeScript', sub: 'Full-Stack', bg: '#3178c6', fg: '#ffffff', mark: 'TS' },
    { label: 'Node.js', sub: 'APIs & Cron', bg: '#15803d', fg: '#ffffff', mark: 'JS' },
    { label: 'Supabase', sub: 'Postgres / Auth', bg: '#10b981', fg: '#052e16', mark: 'SB' },
  ];
  const rightItems = [
    { label: 'Gemini / LLM', sub: 'AI Pipelines', bg: '#2563eb', fg: '#ffffff', mark: 'AI' },
    { label: 'Markets Data', sub: 'Yahoo / DeFi', bg: '#c8102e', fg: '#ffffff', mark: 'T9' },
    { label: 'Solana / Web3', sub: 'Escrow & Pay', bg: '#7c3aed', fg: '#ffffff', mark: 'SOL' },
    { label: 'Vercel', sub: 'Edge Deploy', bg: '#18181b', fg: '#ffffff', mark: '▲' },
  ];

  const drawCol = (items, startX) =>
    items
      .map((item, i) => {
        const x = startX + i * 96;
        return `
    <g transform="translate(${x}, 72)">
      <rect x="20" y="0" width="44" height="44" rx="10" fill="${item.bg}" stroke="${T.cardBorder}"/>
      <text x="42" y="27" text-anchor="middle" fill="${item.fg}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="800">${esc(item.mark)}</text>
      <text x="42" y="64" text-anchor="middle" fill="${T.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12" font-weight="600">${esc(item.label)}</text>
      <text x="42" y="79" text-anchor="middle" fill="${T.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="10">${esc(item.sub)}</text>
    </g>`;
      })
      .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="184" viewBox="0 0 880 184" role="img" aria-label="Core Systems and Ecosystem Integrations">
  <rect width="880" height="184" rx="14" fill="${T.bg}" stroke="${T.cardBorder}" stroke-width="1"/>
  <text x="34" y="34" fill="${T.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="16" font-weight="700">Production stack &amp; domains</text>

  <text x="34" y="58" fill="${T.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12" font-weight="600">Core Engineering Stack</text>
  <line x1="440" y1="46" x2="440" y2="160" stroke="${T.divider}"/>
  <text x="466" y="58" fill="${T.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12" font-weight="600">AI, Finance &amp; Protocols</text>

  ${drawCol(leftItems, 28)}
  ${drawCol(rightItems, 464)}
</svg>`;
}

const PROJECTS = [
  { file: 'proj-trinity9-dark.svg', badge: 'T9', name: 'TRINITY9', domain: 'trinity9.online · Markets, Quant & Wealth', stack: 'Markets · Quant', tag: 'LIVE', spark: [14, 19, 24, 30, 38, 49, 64] },
  { file: 'proj-mirha-dark.svg', badge: 'MC', name: 'Mirha & Co', domain: 'mirhaandco.com · AI Beauty & Wellness', stack: 'Next.js · AI', tag: 'LIVE', spark: [18, 21, 25, 29, 34, 41, 48] },
  { file: 'proj-pact-dark.svg', badge: 'PP', name: 'Pact Protocol', domain: 'Pact-Protocol · AI Agent Escrow & SLA', stack: 'TypeScript', tag: 'OPEN', spark: [10, 14, 16, 22, 24, 29, 34] },
  { file: 'proj-solchat-dark.svg', badge: 'SC', name: 'Solchat', domain: 'solchat.fun · Solana Realtime Chat', stack: 'Solana · Web3', tag: 'LIVE', spark: [12, 16, 21, 22, 28, 31, 36] },
  { file: 'proj-goalrush-dark.svg', badge: 'GR', name: 'GoalRush', domain: 'goalrush.fun · X Layer Prediction Game', stack: 'React · Web3', tag: 'LIVE', spark: [11, 13, 18, 20, 23, 27, 31] },
];

async function main() {
  const stats = await fetchGitHubStats();
  fs.writeFileSync(path.join(OUT_DIR, 'hero-dark.svg'), renderHeroSvg());
  fs.writeFileSync(path.join(OUT_DIR, 'overview-dark.svg'), renderOverviewSvg(stats));
  for (const p of PROJECTS) {
    fs.writeFileSync(path.join(OUT_DIR, p.file), renderProjectRowSvg(p));
  }
  fs.writeFileSync(path.join(OUT_DIR, 'stack-dark.svg'), renderStackSvg());
  console.log('Generated clickable dark SVGs:', fs.readdirSync(OUT_DIR));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
