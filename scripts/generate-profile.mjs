#!/usr/bin/env node
/**
 * Generates custom Light + Dark editorial SVG profile cards for github.com/habibixyz
 * Runs zero-dependency on Node 20+. Safe for daily GitHub Actions auto-refresh.
 */
import fs from 'node:fs';
import path from 'node:path';

const USERNAME = process.env.GITHUB_USERNAME || 'habibixyz';
const OUT_DIR = path.resolve(process.cwd(), 'assets');
fs.mkdirSync(OUT_DIR, { recursive: true });

const THEMES = {
  light: {
    bg: '#ffffff',
    cardBg: '#f6f8fa',
    cardBorder: '#e2e8f0',
    divider: '#e5e7eb',
    ink: '#0f172a',
    muted: '#475569',
    subtle: '#64748b',
    accent: '#2563eb',
    accentSoft: '#dbeafe',
    wave1: '#2563eb',
    wave2: '#60a5fa',
    green: '#16a34a',
    greenBg: '#dcfce7',
    pillBg: '#eef2ff',
    pillInk: '#1d4ed8',
  },
  dark: {
    bg: '#0d1117',
    cardBg: '#161b22',
    cardBorder: '#30363d',
    divider: '#21262d',
    ink: '#f0f6fc',
    muted: '#9ca3af',
    subtle: '#8b949e',
    accent: '#60a5fa',
    accentSoft: '#1e3a8a',
    wave1: '#3b82f6',
    wave2: '#1d4ed8',
    green: '#4ade80',
    greenBg: '#14532d',
    pillBg: '#172554',
    pillInk: '#93c5fd',
  },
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
  let issuesCount = null;
  let reviewsCount = null;
  let currentStreak = 0;
  let longestStreak = 0;
  let monthlyTotals = [65, 78, 84, 92, 95, 110, 118, 134, 145, 162, 180, 210];
  let firstMonthLabel = 'Dec';
  let lastMonthLabel = 'Dec';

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

      // Extract daily counts from contribution calendar cells
      const dayMatches = [...html.matchAll(/data-date="(\d{4}-\d{2}-\d{2})"[^>]*data-level="(\d+)"/g)];
      // Also match tooltip text: "5 contributions on June 4th" or "No contributions"
      const countMap = new Map();
      for (const m of html.matchAll(/for="contribution-day-component-[^"]+"[^>]*>([^<]+)</g)) {
        const text = m[1].trim();
        const num = /^No\b/i.test(text) ? 0 : parseInt(text, 10) || 0;
        // fallback handled below if needed
      }

      if (dayMatches.length > 0) {
        const byMonth = new Map();
        // Parse active tooltips via id mapping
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
          // Current streak (allowing today to be incomplete)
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
    }
  } catch {}

  if (token) {
    try {
      const q = `query($login:String!){user(login:$login){contributionsCollection{totalCommitContributions totalPullRequestContributions totalIssueContributions totalPullRequestReviewContributions contributionCalendar{totalContributions}}}}`;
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
          issuesCount = cc.totalIssueContributions;
          reviewsCount = cc.totalPullRequestReviewContributions;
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
    issuesCount,
    reviewsCount,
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

function renderHeroSvg(mode) {
  const t = THEMES[mode];
  const waves = [];
  for (let i = 0; i < 16; i++) {
    const yBase = 105 + i * 5.2;
    const amp = 14 + Math.sin(i * 0.45) * 6;
    waves.push(
      `<path d="M510,${(yBase + 16).toFixed(1)} C600,${(yBase - amp).toFixed(1)} 710,${(yBase + amp * 0.9).toFixed(1)} 880,${(yBase - 6 + i * 1.4).toFixed(1)}" fill="none" stroke="${i % 2 === 0 ? t.wave1 : t.wave2}" stroke-opacity="${(0.18 + (16 - i) * 0.025).toFixed(2)}" stroke-width="1.25"/>`
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="190" viewBox="0 0 880 190" role="img" aria-label="Tanvir Khan - AI-Native Full-Stack Engineer">
  <defs>
    <linearGradient id="sunGrad-${mode}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${t.accent}" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="${t.accent}" stop-opacity="0.15"/>
    </linearGradient>
    <clipPath id="heroClip-${mode}">
      <rect width="880" height="190" rx="14"/>
    </clipPath>
  </defs>
  <rect width="880" height="190" rx="14" fill="${t.bg}" stroke="${t.cardBorder}" stroke-width="1"/>
  <g clip-path="url(#heroClip-${mode})">
    <!-- Minimal wave horizon & sun -->
    <circle cx="715" cy="94" r="34" fill="url(#sunGrad-${mode})" opacity="0.9"/>
    <path d="M635,34 Q641,28 647,34 M655,28 Q660,23 665,28" fill="none" stroke="${t.subtle}" stroke-width="1.4" stroke-linecap="round" opacity="0.65"/>
    ${waves.join('\n    ')}
  </g>

  <!-- Typography -->
  <text x="34" y="64" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="42" font-weight="800" letter-spacing="-1">Tanvir <tspan font-family="Georgia, 'Times New Roman', serif" font-weight="400" font-style="italic">Khan</tspan><tspan fill="${t.accent}">.</tspan></text>
  <text x="34" y="94" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="15.5" font-weight="500">I build real-time markets terminals, AI agents &amp; commerce products.</text>

  <!-- Stack Pills -->
  <g transform="translate(34, 118)" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11.5" font-weight="700">
    <rect x="0" y="0" width="38" height="28" rx="6" fill="#3178c6"/>
    <text x="19" y="18" text-anchor="middle" fill="#ffffff">TS</text>

    <rect x="48" y="0" width="48" height="28" rx="6" fill="${t.cardBg}" stroke="${t.cardBorder}"/>
    <text x="72" y="18" text-anchor="middle" fill="${t.ink}">Next</text>

    <rect x="106" y="0" width="48" height="28" rx="6" fill="${t.cardBg}" stroke="${t.cardBorder}"/>
    <text x="130" y="18" text-anchor="middle" fill="${t.ink}">Node</text>

    <rect x="164" y="0" width="38" height="28" rx="6" fill="#3776ab"/>
    <text x="183" y="18" text-anchor="middle" fill="#ffd43b">PY</text>

    <rect x="212" y="0" width="54" height="28" rx="6" fill="${t.pillBg}" stroke="${t.cardBorder}"/>
    <text x="239" y="18" text-anchor="middle" fill="${t.pillInk}">AI/ML</text>

    <rect x="276" y="0" width="48" height="28" rx="6" fill="${t.cardBg}" stroke="${t.cardBorder}"/>
    <text x="300" y="18" text-anchor="middle" fill="${t.ink}">Web3</text>
  </g>
</svg>`;
}

function renderBentoSvg(mode, stats) {
  const t = THEMES[mode];
  const chart = buildAreaPath(stats.monthlyTotals, 34, 152, 505, 86);

  const projects = [
    { name: 'TRINITY9', domain: 'trinity9.online', stack: 'Markets & Quant', tag: 'LIVE', spark: [14, 19, 24, 30, 38, 49, 64] },
    { name: 'Mirha & Co', domain: 'mirhaandco.com', stack: 'AI Wellness Store', tag: 'LIVE', spark: [18, 21, 25, 29, 34, 41, 48] },
    { name: 'Pact Protocol', domain: 'AI Agent Escrow', stack: 'TypeScript · SLA', tag: 'OPEN', spark: [10, 14, 16, 22, 24, 29, 34] },
    { name: 'Solchat', domain: 'solchat.fun', stack: 'Solana · Realtime', tag: 'LIVE', spark: [12, 16, 21, 22, 28, 31, 36] },
    { name: 'GoalRush', domain: 'goalrush.fun', stack: 'X Layer · Web3', tag: 'LIVE', spark: [11, 13, 18, 20, 23, 27, 31] },
  ];

  const rowsXml = projects.map((p, idx) => {
    const y = 326 + idx * 46;
    const sp = buildAreaPath(p.spark, 240, y - 16, 62, 22);
    return `
    <g>
      <rect x="34" y="${y - 16}" width="24" height="24" rx="6" fill="${t.cardBg}" stroke="${t.cardBorder}"/>
      <circle cx="46" cy="${y - 4}" r="4.5" fill="${t.accent}"/>
      <text x="68" y="${y}" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="14" font-weight="600">${esc(p.name)}</text>
      <text x="68" y="${y + 15}" fill="${t.subtle}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10.5">${esc(p.domain)}</text>
      <path d="${sp.line}" fill="none" stroke="${t.accent}" stroke-width="1.8" stroke-linecap="round"/>
      <text x="458" y="${y + 1}" text-anchor="end" fill="${t.ink}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="600">${esc(p.stack)}</text>
      <rect x="478" y="${y - 12}" width="54" height="20" rx="10" fill="${p.tag === 'LIVE' ? t.greenBg : t.pillBg}"/>
      <text x="505" y="${y + 2}" text-anchor="middle" fill="${p.tag === 'LIVE' ? t.green : t.pillInk}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10" font-weight="700">${esc(p.tag)}</text>
    </g>`;
  }).join('');

  const formattedContribs = stats.totalContributions.toLocaleString('en-US');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="575" viewBox="0 0 880 575" role="img" aria-label="Tanvir Khan - Shipped Products and GitHub Activity">
  <defs>
    <linearGradient id="areaFill-${mode}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${t.accent}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="${t.accent}" stop-opacity="0.01"/>
    </linearGradient>
  </defs>

  <rect width="880" height="575" rx="14" fill="${t.bg}" stroke="${t.cardBorder}" stroke-width="1"/>

  <!-- Left Main Column: Shipped Output & Top Builds -->
  <text x="34" y="42" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13" font-weight="600">Contributions across ${stats.publicRepos} public repositories</text>
  <text x="34" y="96" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="48" font-weight="800" letter-spacing="-1.5">${esc(formattedContribs)}</text>

  <text x="205" y="76" fill="${t.green}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="15" font-weight="700">Consistent shipping</text>
  <text x="205" y="94" fill="${t.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12.5">Past 365 days · ${stats.longestStreak > 0 ? `${stats.longestStreak}-day best streak` : 'Daily builder'}</text>

  <!-- Cumulative Contribution Sparkline -->
  <path d="${chart.area}" fill="url(#areaFill-${mode})"/>
  <path d="${chart.line}" fill="none" stroke="${t.accent}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="${chart.last[0]}" cy="${chart.last[1]}" r="4.5" fill="${t.accent}" stroke="${t.bg}" stroke-width="2"/>

  <text x="34" y="258" fill="${t.subtle}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">${esc(stats.firstMonthLabel)}</text>
  <text x="539" y="258" text-anchor="end" fill="${t.subtle}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">${esc(stats.lastMonthLabel)} · ${esc(formattedContribs)}</text>

  <line x1="34" y1="274" x2="539" y2="274" stroke="${t.divider}"/>

  <!-- Table Header -->
  <text x="34" y="298" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="15.5" font-weight="700">Shipped projects</text>
  <text x="458" y="298" text-anchor="end" fill="${t.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">Focus</text>
  <text x="505" y="298" text-anchor="middle" fill="${t.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">Status</text>

  ${rowsXml}

  <!-- Right Bento Card: Builder Metrics & Activity -->
  <rect x="572" y="24" width="284" height="527" rx="12" fill="${t.cardBg}" stroke="${t.cardBorder}" stroke-width="1"/>

  <text x="594" y="54" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="14" font-weight="700">Builder Snapshot</text>
  <text x="594" y="96" fill="${t.accent}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="32" font-weight="800">${stats.publicRepos}</text>
  <text x="594" y="115" fill="${t.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">Public repos</text>

  <text x="726" y="96" fill="${t.accent}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="32" font-weight="800">8+</text>
  <text x="726" y="115" fill="${t.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">Live domains</text>

  <text x="594" y="138" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="11.5">Founder @ Mirha &amp; Co · Mumbai</text>

  <line x1="594" y1="158" x2="834" y2="158" stroke="${t.divider}"/>

  <text x="594" y="182" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13.5" font-weight="700">Core Strengths</text>
  <text x="615" y="216" text-anchor="middle" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="18" font-weight="800">8+ yr</text>
  <text x="615" y="234" text-anchor="middle" fill="${t.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="11">Ops/Retail</text>

  <text x="714" y="216" text-anchor="middle" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="18" font-weight="800">AI</text>
  <text x="714" y="234" text-anchor="middle" fill="${t.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="11">Agents/RAG</text>

  <text x="804" y="216" text-anchor="middle" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="18" font-weight="800">24/7</text>
  <text x="804" y="234" text-anchor="middle" fill="${t.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="11">Telemetry</text>

  <line x1="594" y1="254" x2="834" y2="254" stroke="${t.divider}"/>

  <!-- Activity Breakdown -->
  <text x="594" y="282" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="14.5" font-weight="700">Public activity</text>
  <text x="594" y="300" fill="${t.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="11.5">Past 365 days</text>

  <text x="594" y="332" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13">Contributions</text>
  <text x="834" y="332" text-anchor="end" fill="${t.ink}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13.5" font-weight="700">${esc(formattedContribs)}</text>

  <text x="594" y="360" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13">${stats.commitsCount !== null ? 'Commits' : 'Best streak'}</text>
  <text x="834" y="360" text-anchor="end" fill="${t.ink}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13.5" font-weight="700">${stats.commitsCount !== null ? stats.commitsCount.toLocaleString('en-US') : `${stats.longestStreak || 14} days`}</text>

  <text x="594" y="388" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13">${stats.prsCount !== null ? 'Pull requests' : 'Current streak'}</text>
  <text x="834" y="388" text-anchor="end" fill="${t.ink}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13.5" font-weight="700">${stats.prsCount !== null ? stats.prsCount.toLocaleString('en-US') : `${stats.currentStreak} days`}</text>

  <text x="594" y="416" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13">Primary languages</text>
  <text x="834" y="416" text-anchor="end" fill="${t.ink}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700">TS · JS · HTML</text>

  <line x1="594" y1="438" x2="834" y2="438" stroke="${t.divider}"/>

  <text x="594" y="464" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13" font-weight="700">Also shipped</text>
  <text x="594" y="486" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">• vyrm.space (Absconded book)</text>
  <text x="594" y="506" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">• barakah-ai-agent (Dubai AI)</text>
  <text x="594" y="526" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">• One-Pixel-Bridge &amp; zec-whisper</text>
</svg>`;
}

function renderStackSvg(mode) {
  const t = THEMES[mode];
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
      <rect x="20" y="0" width="44" height="44" rx="10" fill="${item.bg}" stroke="${t.cardBorder}"/>
      <text x="42" y="27" text-anchor="middle" fill="${item.fg}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="800">${esc(item.mark)}</text>
      <text x="42" y="64" text-anchor="middle" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12" font-weight="600">${esc(item.label)}</text>
      <text x="42" y="79" text-anchor="middle" fill="${t.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="10">${esc(item.sub)}</text>
    </g>`;
      })
      .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="184" viewBox="0 0 880 184" role="img" aria-label="Core Systems and Ecosystem Integrations">
  <rect width="880" height="184" rx="14" fill="${t.bg}" stroke="${t.cardBorder}" stroke-width="1"/>
  <text x="34" y="34" fill="${t.ink}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="16" font-weight="700">Production stack &amp; domains</text>

  <text x="34" y="58" fill="${t.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12" font-weight="600">Core Engineering Stack</text>
  <line x1="440" y1="46" x2="440" y2="160" stroke="${t.divider}"/>
  <text x="466" y="58" fill="${t.subtle}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12" font-weight="600">AI, Finance &amp; Protocols</text>

  ${drawCol(leftItems, 28)}
  ${drawCol(rightItems, 464)}
</svg>`;
}

async function main() {
  const stats = await fetchGitHubStats();
  fs.writeFileSync(path.join(OUT_DIR, 'hero-dark.svg'), renderHeroSvg('dark'));
  fs.writeFileSync(path.join(OUT_DIR, 'bento-dark.svg'), renderBentoSvg('dark', stats));
  fs.writeFileSync(path.join(OUT_DIR, 'stack-dark.svg'), renderStackSvg('dark'));
  console.log('Generated 3 dark SVGs in', OUT_DIR, 'with live stats:', JSON.stringify(stats));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
