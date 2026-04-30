import { describe, it, expect, vi, beforeEach } from 'vitest';
import { search, fetchPageContent, parseArgs } from './websearch.js';
import type { ParsedArgs } from './websearch.js';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const SEARCH_RESULTS_HTML = `
<html><body>
  <div class="result">
    <h3><a href="https://www.baidu.com/link?url=abc123" mu="https://example.com">Example Title</a></h3>
    <div class="c-abstract">This is a summary.</div>
  </div>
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
// Mock fetch setup
// ---------------------------------------------------------------------------

function mockFetch(
  ok: boolean,
  body: string,
  status = 200,
  statusText = 'OK',
) {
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
// Tests
// ---------------------------------------------------------------------------

describe('search()', () => {
  it('returns parsed search results', async () => {
    mockFetch(true, SEARCH_RESULTS_HTML);

    const results = await search('test');
    expect(results).toHaveLength(1);
    expect(results[0]).toEqual({
      title: 'Example Title',
      summary: 'This is a summary.',
      url: 'https://example.com',
    });
  });

  it('throws when no results found', async () => {
    mockFetch(true, '<html><body>No results</body></html>');

    await expect(search('noresults')).rejects.toThrow('No search results found');
  });

  it('throws on HTTP error', async () => {
    mockFetch(false, '', 403, 'Forbidden');

    await expect(search('blocked')).rejects.toThrow('HTTP 403');
  });
});

describe('fetchPageContent()', () => {
  it('extracts clean text from HTML', async () => {
    mockFetch(true, PAGE_HTML);

    const text = await fetchPageContent('https://example.com');
    expect(text).toBe('Hello World');
  });

  it('normalizes whitespace', async () => {
    mockFetch(true, PAGE_HTML_WHITESPACE);

    const text = await fetchPageContent('https://example.com');
    expect(text).toBe('Line1 Line2');
  });

  it('throws on HTTP error', async () => {
    mockFetch(false, '', 500, 'Internal Server Error');

    await expect(fetchPageContent('https://fail.com')).rejects.toThrow('HTTP 500');
  });
});

describe('parseArgs()', () => {
  it('defaults to help when no arguments', () => {
    expect(parseArgs([])).toEqual({ command: 'help' } satisfies ParsedArgs);
  });

  it('returns help with --help flag', () => {
    expect(parseArgs(['--help'])).toEqual({ command: 'help' });
    expect(parseArgs(['-h'])).toEqual({ command: 'help' });
  });

  it('parses search command', () => {
    expect(parseArgs(['search', 'hello world'])).toEqual({
      command: 'search',
      query: 'hello world',
      json: false,
    } satisfies ParsedArgs);
  });

  it('parses search with --json', () => {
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

  it('throws if search missing query', () => {
    expect(() => parseArgs(['search'])).toThrow('Search command requires a query string.');
  });

  it('throws if fetch missing URL', () => {
    expect(() => parseArgs(['fetch'])).toThrow('Fetch command requires a URL.');
  });

  it('throws on unknown command', () => {
    expect(() => parseArgs(['invalid'])).toThrow('Unknown command');
  });
});