// websearch.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { search, fetchPageContent, parseArgs } from './websearch.js';
import type { ParsedArgs } from './websearch.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const BING_RESULTS_HTML = `
<html><body>
  <ol id="b_results">
    <li class="b_algo">
      <h2><a href="https://example.com/page1">Example Title 1</a></h2>
      <div class="b_caption">
        <p>This is a summary for the first result.</p>
      </div>
    </li>
    <li class="b_algo">
      <h2><a href="/page2">Relative URL Example</a></h2>
      <div class="b_caption">
        <p>Summary with relative link.</p>
      </div>
    </li>
    <li class="b_algo">
      <h2><a href="https://example.com/page3">Example Title 3</a></h2>
      <div class="b_caption">
        <div class="b_lineclamp2">Summary from lineclamp2</div>
      </div>
    </li>
  </ol>
</body></html>`;

const PAGE_HTML = `
<!DOCTYPE html>
<html><head><script>alert(1)</script><style>body{}</style></head>
<body>
  <h1>Hello</h1>
  <p>World</p>
</body></html>`;

const PAGE_HTML_WHITESPACE = `
<html> <head></head> <body>
  <div>  Line1   </div>
  <div>  Line2   </div>
</body></html>`;

// ---------------------------------------------------------------------------
// Mock fetch
// ---------------------------------------------------------------------------

function mockFetch(ok: boolean, body: string, status = 200, statusText = 'OK') {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok,
      status,
      statusText,
      text: async () => body,
    }),
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// search()
// ---------------------------------------------------------------------------

describe('search()', () => {
  it('parses Bing search results correctly', async () => {
    mockFetch(true, BING_RESULTS_HTML);

    const results = await search('test');
    expect(results).toHaveLength(3);

    expect(results[0]).toEqual({
      title: 'Example Title 1',
      summary: 'This is a summary for the first result.',
      url: 'https://example.com/page1',
    });

    expect(results[1]).toEqual({
      title: 'Relative URL Example',
      summary: 'Summary with relative link.',
      url: 'https://cn.bing.com/page2',
    });

    expect(results[2]).toEqual({
      title: 'Example Title 3',
      summary: 'Summary from lineclamp2',
      url: 'https://example.com/page3',
    });
  });

  it('throws when no results are found', async () => {
    mockFetch(true, '<html><body>No results</body></html>');
    await expect(search('noresults')).rejects.toThrow('No search results found');
  });

  it('throws on HTTP error', async () => {
    mockFetch(false, '', 403, 'Forbidden');
    await expect(search('blocked')).rejects.toThrow('HTTP 403');
  });
});

// ---------------------------------------------------------------------------
// fetchPageContent()
// ---------------------------------------------------------------------------

describe('fetchPageContent()', () => {
  it('extracts clean text', async () => {
    mockFetch(true, PAGE_HTML);
    expect(await fetchPageContent('https://example.com')).toBe('Hello World');
  });

  it('normalizes whitespace', async () => {
    mockFetch(true, PAGE_HTML_WHITESPACE);
    expect(await fetchPageContent('https://example.com')).toBe('Line1 Line2');
  });

  it('throws on HTTP error', async () => {
    mockFetch(false, '', 500, 'Internal Server Error');
    await expect(fetchPageContent('https://fail.com')).rejects.toThrow('HTTP 500');
  });
});

// ---------------------------------------------------------------------------
// parseArgs()
// ---------------------------------------------------------------------------

describe('parseArgs()', () => {
  it('defaults to help with no args', () => {
    expect(parseArgs([])).toEqual({ command: 'help' } satisfies ParsedArgs);
  });

  it('--help and -h trigger help', () => {
    expect(parseArgs(['--help'])).toEqual({ command: 'help' });
    expect(parseArgs(['-h'])).toEqual({ command: 'help' });
  });

  it('parses search command', () => {
    expect(parseArgs(['search', 'hello'])).toEqual({
      command: 'search',
      query: 'hello',
      json: false,
    } satisfies ParsedArgs);
  });

  it('handles --json flag', () => {
    expect(parseArgs(['search', 'test', '--json'])).toEqual({
      command: 'search',
      query: 'test',
      json: true,
    } satisfies ParsedArgs);
  });

  it('parses fetch command', () => {
    expect(parseArgs(['fetch', 'https://example.com'])).toEqual({
      command: 'fetch',
      url: 'https://example.com',
      json: false,
    } satisfies ParsedArgs);
  });

  it('throws when search misses query', () => {
    expect(() => parseArgs(['search'])).toThrow('Search command requires a query string.');
  });

  it('throws when fetch misses URL', () => {
    expect(() => parseArgs(['fetch'])).toThrow('Fetch command requires a URL.');
  });

  it('throws on unknown command', () => {
    expect(() => parseArgs(['invalid'])).toThrow('Unknown command');
  });
});