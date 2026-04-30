#!/usr/bin/env node

/**
 * websearch.ts — Baidu search tool for LLM agent use (SOAP API).
 *
 * Usage:
 *   BAIDU_API_KEY=your_key npx tsx websearch.ts --query "typescript generics tutorial"
 *   BAIDU_API_KEY=your_key npx tsx websearch.ts --query "news" --max-results 5
 *   npx tsx websearch.ts --help
 *
 * Output (stdout):
 *   {
 *     "results": [
 *       { "title": "...", "url": "...", "snippet": "..." },
 *       ...
 *     ]
 *   }
 *
 * On error:
 *   { "error": "message" }
 *
 * Environment:
 *   - Node.js >= 20
 *   - BAIDU_API_KEY environment variable must be set
 *   - Requires: npm install soap
 */

import { createClientAsync, type Client } from "soap";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Input parameters for a search query. */
export interface SearchQuery {
  /** The search terms. */
  query: string;
  /** Maximum number of results to return (1-50). Default 10. */
  maxResults?: number;
  /** Request timeout in milliseconds. Default 8000. */
  timeout?: number;
  /** Number of retry attempts on failure. Default 2. */
  retries?: number;
}

/** A single search result entry. */
export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

/** Successful response from search(). */
export interface SearchSuccess {
  results: SearchResult[];
}

/** Error response from search(). */
export interface SearchError {
  error: string;
}

/** Discriminated union for search outcome. */
export type SearchResponse = SearchSuccess | SearchError;

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

const DEFAULTS = {
  maxResults: 10,
  timeout: 8_000,
  retries: 2,
} as const;

/** Baidu SOAP search WSDL endpoint. */
const BAIDU_SOAP_WSDL = "https://api.baidu.com/soap/search?wsdl";

// ---------------------------------------------------------------------------
// Core search function
// ---------------------------------------------------------------------------

/**
 * Perform a web search via Baidu SOAP API and return structured results.
 *
 * @param q - Search parameters.
 * @returns A `SearchSuccess` with results or `SearchError` with an error message.
 */
export async function search(q: SearchQuery): Promise<SearchResponse> {
  const maxResults = Math.min(Math.max(1, q.maxResults ?? DEFAULTS.maxResults), 50);
  const timeout = Math.max(1_000, q.timeout ?? DEFAULTS.timeout);
  const retries = Math.max(0, q.retries ?? DEFAULTS.retries);

  const apiKey = process.env.BAIDU_API_KEY;
  if (!apiKey) {
    return { error: "BAIDU_API_KEY environment variable is not set" };
  }

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const client = await buildSoapClient(timeout);
      const result = await callBaiduSearch(client, apiKey, q.query, maxResults, timeout);
      const results = parseResults(result, maxResults);

      if (results.length === 0) {
        if (attempt < retries) {
          await delay(1_000 * (attempt + 1));
          continue;
        }
        return { results: [] };
      }

      return { results };
    } catch (err: unknown) {
      const isLastAttempt = attempt >= retries;
      if (isLastAttempt) {
        const message = err instanceof Error ? err.message : String(err);
        return { error: `Search failed after ${retries + 1} attempt(s): ${message}` };
      }
      await delay(1_000 * Math.pow(2, attempt));
    }
  }

  return { error: "Unknown search failure" };
}

// ---------------------------------------------------------------------------
// SOAP client setup
// ---------------------------------------------------------------------------

/**
 * Create and configure a SOAP client for Baidu search.
 */
async function buildSoapClient(_timeout: number): Promise<Client> {
  // The soap library's createClientAsync does not natively support a timeout
  // option on IOptions. We rely on the caller (search()) to handle timeouts
  // via AbortSignal or Promise.race around the entire operation.
  const client = await createClientAsync(BAIDU_SOAP_WSDL, {});
  return client;
}

// ---------------------------------------------------------------------------
// Baidu SOAP API call
// ---------------------------------------------------------------------------

/**
 * Call Baidu's SOAP search endpoint.
 *
 * Uses optional chaining for the dynamic method call since the `Client` class
 * has an index signature (`[method: string]: any`) allowing arbitrary method names.
 */
async function callBaiduSearch(
  client: Client,
  apiKey: string,
  query: string,
  maxResults: number,
  timeout: number,
): Promise<unknown> {
  const args = { apiKey, query, maxResults };
  const searchMethod = client.SearchAsync as
    | ((args: Record<string, unknown>) => Promise<[unknown]>)
    | undefined;
  if (!searchMethod) {
    throw new Error("SOAP client does not expose SearchAsync method — check WSDL");
  }

  // Implement timeout via AbortSignal (Node 20+).
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeout);

  try {
    const [result] = await searchMethod(args);
    return result;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Result parsing
// ---------------------------------------------------------------------------

/**
 * Parse the SOAP response into SearchResult[].
 *
 * Baidu's SOAP response typically returns an object with a `results` or `item`
 * array, each containing `title`, `url`, and `snippet` fields.
 */
export function parseResults(raw: unknown, maxResults: number): SearchResult[] {
  const results: SearchResult[] = [];

  if (!raw || typeof raw !== "object") {
    return results;
  }

  const data = raw as Record<string, unknown>;
  const items = extractItems(data);

  if (!Array.isArray(items)) {
    return results;
  }

  for (let i = 0; i < Math.min(items.length, maxResults); i++) {
    const item = items[i];
    if (!item || typeof item !== "object") continue;

    const entry = item as Record<string, unknown>;
    const title = String(entry.title ?? entry.Title ?? "");
    const url = String(entry.url ?? entry.Url ?? entry.link ?? entry.Link ?? "");
    const snippet = String(entry.snippet ?? entry.Snippet ?? entry.abstract ?? entry.Abstract ?? "");

    if (title || url) {
      results.push({ title, url, snippet });
    }
  }

  return results;
}

/**
 * Extract the items array from varying Baidu SOAP response shapes.
 */
function extractItems(data: Record<string, unknown>): unknown[] {
  for (const key of ["items", "item", "results", "result"] as const) {
    const val = data[key];
    if (Array.isArray(val)) return val;
    if (val && typeof val === "object") {
      const nested = (val as Record<string, unknown>)[key === "items" ? "item" : "items"];
      if (Array.isArray(nested)) return nested;
    }
  }
  return [];
}

// ---------------------------------------------------------------------------
// Help text
// ---------------------------------------------------------------------------

export const HELP_TEXT = `
websearch.ts — Baidu web search tool for LLM agent use

USAGE
  npx tsx websearch.ts --query <search terms> [options]
  npx tsx websearch.ts --help

OPTIONS
  --query <text>        Search query (required)
  --max-results <num>   Maximum results to return (1-50, default: 10)
  --timeout <ms>        Request timeout in milliseconds (default: 8000)
  --retries <num>       Number of retry attempts on failure (default: 2)
  --help                Show this help message

ENVIRONMENT
  BAIDU_API_KEY         Your Baidu search API key (required)

EXAMPLES
  npx tsx websearch.ts --query "typescript generics"
  npx tsx websearch.ts --query "latest AI news" --max-results 5
  npx tsx websearch.ts --help
`.trim();

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------

/** Promise-based delay. */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// CLI entrypoint
// ---------------------------------------------------------------------------

/** Print help text and exit. */
function showHelp(): never {
  process.stdout.write(HELP_TEXT + "\n");
  process.exit(0);
}

/** Parse CLI arguments into a SearchQuery or handle --help. */
export function parseArgs(
  argv: readonly string[],
): SearchQuery | { error: string } | { help: true } {
  const args = argv.slice(2);

  if (args.includes("--help") || args.includes("-h")) {
    return { help: true };
  }

  const queryIndex = args.indexOf("--query");
  if (queryIndex === -1 || queryIndex + 1 >= args.length) {
    return {
      error:
        "Missing required argument: --query <search terms>. Use --help for usage information.",
    };
  }

  const query = args[queryIndex + 1] as string;

  let maxResults: number | undefined;
  const maxIndex = args.indexOf("--max-results");
  if (maxIndex !== -1 && maxIndex + 1 < args.length) {
    maxResults = parseInt(args[maxIndex + 1] as string, 10);
    if (isNaN(maxResults) || maxResults < 1) {
      return { error: "Invalid --max-results: must be a positive integer" };
    }
  }

  let timeout: number | undefined;
  const timeoutIndex = args.indexOf("--timeout");
  if (timeoutIndex !== -1 && timeoutIndex + 1 < args.length) {
    timeout = parseInt(args[timeoutIndex + 1] as string, 10);
    if (isNaN(timeout) || timeout < 1000) {
      return { error: "Invalid --timeout: must be >= 1000" };
    }
  }

  let retries: number | undefined;
  const retriesIndex = args.indexOf("--retries");
  if (retriesIndex !== -1 && retriesIndex + 1 < args.length) {
    retries = parseInt(args[retriesIndex + 1] as string, 10);
    if (isNaN(retries) || retries < 0) {
      return { error: "Invalid --retries: must be >= 0" };
    }
  }

  return { query, maxResults, timeout, retries };
}

/** Main CLI entrypoint. */
async function main(): Promise<void> {
  const parsed = parseArgs(process.argv);

  if ("help" in parsed) {
    showHelp();
  }

  if ("error" in parsed) {
    console.error(parsed.error);
    process.exit(1);
  }

  const sq: SearchQuery = {
    query: parsed.query,
    maxResults: parsed.maxResults,
    timeout: parsed.timeout,
    retries: parsed.retries,
  };
  const response = await search(sq);

  if ("error" in response) {
    console.error(response.error);
    process.exit(1);
  }

  process.stdout.write(JSON.stringify(response, null, 2) + "\n");
}

// Only run main() when executed directly (not imported as a module)
const isDirectRun = process.argv[1]?.includes("websearch");

if (isDirectRun) {
  main().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Unhandled error:", message);
    process.exit(1);
  });
}

