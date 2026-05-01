#!/usr/bin/env -S npx tsx
import * as cheerio from 'cheerio';
import type { Element } from 'domhandler';
import type { CheerioAPI } from 'cheerio';
import { fileURLToPath } from 'url';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SearchResult = Readonly<{
  title: string;
  summary: string;
  url: string;
}>;

type Command = 'search' | 'fetch' | 'help';

export type ParsedArgs = Readonly<
  | { command: 'search'; query: string; json: boolean }
  | { command: 'fetch'; url: string; json: boolean }
  | { command: 'help' }
>;

// ---------------------------------------------------------------------------
// Help Text
// ---------------------------------------------------------------------------

const HELP_TEXT = `
Usage: websearch.ts <command> [options]

Commands:
  search <query>  Search Bing (cn.bing.com) and display results
  fetch <url>      Fetch a URL and print its cleaned text

Options:
  --json          Output results as JSON
  -h, --help      Show this help text

Examples:
  npx tsx websearch.ts search "TypeScript best practices"
  npx tsx websearch.ts fetch https://example.com --json
`.trim();

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const BING_SEARCH_URL = 'https://cn.bing.com/search';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
const BING_BASE_URL = 'https://cn.bing.com';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText} for ${url}`);
  }

  return response.text();
}

/**
 * Cleans HTML by removing all non-content tags and normalizing whitespace.
 */
function extractTextFromHtml(html: string): string {
  const $ = cheerio.load(html);
  $('script, style, noscript, iframe, svg, head, link, meta').remove();
  const bodyText = $('body').text();
  return bodyText.replace(/\s+/g, ' ').trim();
}

/**
 * Resolves a potentially relative URL to an absolute URL using the base.
 */
function toAbsoluteUrl(href: string, base: string): string {
  try {
    return new URL(href, base).href;
  } catch {
    return href;
  }
}

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

export function parseArgs(rawArgs: string[]): ParsedArgs {
  const args = rawArgs.filter(Boolean);
  const jsonFlag = args.includes('--json');

  if (args.includes('--help') || args.includes('-h') || args.length === 0) {
    return { command: 'help' };
  }

  const [command, ...rest] = args.filter(arg => arg !== '--json');

  if (command === 'search') {
    const query = rest.join(' ').trim();
    if (!query) {
      throw new Error('Search command requires a query string.');
    }
    return { command: 'search', query, json: jsonFlag };
  }

  if (command === 'fetch') {
    const url = rest[0];
    if (!url) {
      throw new Error('Fetch command requires a URL.');
    }
    return { command: 'fetch', url, json: jsonFlag };
  }

  throw new Error(`Unknown command: ${command}. Use --help to see usage.`);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Searches cn.bing.com and returns structured results (title, summary, url).
 */
export async function search(query: string): Promise<SearchResult[]> {
  const searchUrl = `${BING_SEARCH_URL}?q=${encodeURIComponent(query)}`;
  const html = await fetchText(searchUrl);
  const $ = cheerio.load(html);
  const results: SearchResult[] = [];

  // Bing results are typically within <li class="b_algo">
  $('li.b_algo').each((_index, element) => {
    const $el = $(element);
    const titleEl = $el.find('h2 a').first();
    if (titleEl.length === 0) return;

    const title = titleEl.text().trim();
    const rawHref = (titleEl.attr('href') ?? '').trim();
    if (!rawHref) return;
    const url = toAbsoluteUrl(rawHref, BING_BASE_URL);

    // Summary: try multiple possible containers
    let summary = '';
    const summarySelectors = [
      '.b_caption p',
      '.b_lineclamp2',
      '.b_algoSlug',
      '.b_caption .b_attribution + p',
    ];

    for (const sel of summarySelectors) {
      const el = $el.find(sel).first();
      if (el.length) {
        const text = el.text().trim();
        if (text) {
          summary = text;
          break;
        }
      }
    }

    if (title && url) {
      results.push({ title, summary, url });
    }
  });

  if (results.length === 0) {
    throw new Error('No search results found. Perhaps the page structure changed or the request was blocked.');
  }

  return results;
}

/**
 * Fetches a URL and returns clean, human‑readable text.
 */
export async function fetchPageContent(url: string): Promise<string> {
  const html = await fetchText(url);
  return extractTextFromHtml(html);
}

// ---------------------------------------------------------------------------
// CLI execution
// ---------------------------------------------------------------------------

async function runCli(): Promise<void> {
  const rawArgs = process.argv.slice(2);
  let parsed: ParsedArgs;

  try {
    parsed = parseArgs(rawArgs);
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`);
    process.exit(1);
  }

  if (parsed.command === 'help') {
    console.log(HELP_TEXT);
    return;
  }

  try {
    if (parsed.command === 'search') {
      const results = await search(parsed.query);
      if (parsed.json) {
        console.log(JSON.stringify(results, null, 2));
      } else {
        for (let i = 0; i < results.length; i++) {
          const r = results[i];
          console.log(`[${i + 1}] ${r.title}`);
          if (r.summary) console.log(`    ${r.summary}`);
          console.log(`    ${r.url}\n`);
        }
      }
    } else if (parsed.command === 'fetch') {
      const text = await fetchPageContent(parsed.url);
      if (parsed.json) {
        console.log(JSON.stringify({ content: text }));
      } else {
        console.log(text);
      }
    }
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`);
    process.exit(1);
  }
}

// Entry point guard
const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && fileURLToPath(`file://${process.argv[1]}`) === currentFile) {
  void runCli();
}