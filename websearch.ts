#!/usr/bin/env -S npx tsx
import * as cheerio from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import type { Element } from 'domhandler';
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
  search <query>  Search Baidu and display results
  fetch <url>      Fetch a URL and print its cleaned text

Options:
  --json          Output results as JSON
  -h, --help      Show this help text

Examples:
  npx tsx websearch.ts search "TypeScript best practices"
  npx tsx websearch.ts fetch https://example.com --json
`.trim();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const BAIDU_SEARCH_URL = 'https://www.baidu.com/s';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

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

function extractRealUrl(element: Element, $: CheerioAPI): string {
  const mu = $(element).attr('mu');
  if (mu) return mu.trim();

  const href = $(element).attr('href');
  if (!href) return '';

  if (href.includes('baidu.com/link')) {
    try {
      const parsed = new URL(href);
      const target = parsed.searchParams.get('url');
      if (target) return target;
    } catch {
      // ignore parse errors
    }
  }

  return href.trim();
}

function extractTextFromHtml(html: string): string {
  const $ = cheerio.load(html);
  $('script, style, noscript, iframe, svg, head, link, meta').remove();
  const bodyText = $('body').text();
  return bodyText.replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// CLI argument parsing (exported for testing)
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

export async function search(query: string): Promise<SearchResult[]> {
  const searchUrl = `${BAIDU_SEARCH_URL}?wd=${encodeURIComponent(query)}`;
  const html = await fetchText(searchUrl);
  const $ = cheerio.load(html);
  const results: SearchResult[] = [];

  $('.result').each((_index, element) => {
    const $el = $(element);
    const titleElement = $el.find('h3 a').first();
    if (titleElement.length === 0) return;

    const title = titleElement.text().trim();
    const url = extractRealUrl(titleElement[0], $);
    const summary =
      $el.find('.c-abstract').first().text().trim() ||
      $el.find('.content-right_8Zs40').text().trim() ||
      $el.find('.c-span-last').text().trim() ||
      $el.find('.c-row').text().trim() ||
      '';

    if (title && url) {
      results.push({ title, summary, url });
    }
  });

  if (results.length === 0) {
    throw new Error('No search results found. The page may be blocked or the DOM has changed.');
  }

  return results;
}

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
          console.log(`    ${r.summary}`);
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