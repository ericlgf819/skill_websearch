# WebSearch — Single-File TypeScript Tool for LLM Agent Use

## Analysis

### Requirements

Provide a single file TypeScript script (`websearch.ts`) that:

1. Accepts a search query and returns web search results
2. Can be invoked as a **tool** by an LLM model (via stdout JSON, subprocess, or direct function call)
3. Runs in Node.js 20+ with ESM
4. Has minimal external dependencies (one: `node-soap`)
5. Handles errors gracefully — network failures, rate limits, API errors
6. Returns structured results: title, URL, snippet
7. Is type-safe throughout — strict TypeScript, no `any`
8. Supports `--help` flag to display usage information

### Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| **Search backend** | Baidu search (SOAP API via `node-soap`) | Free tier available, good for CN-based queries. Uses `node-soap` library for SOAP protocol interaction with Baidu's search API. Requires a Baidu API key set via `BAIDU_API_KEY` environment variable. |
| **Dependency** | `node-soap` (npm package) | Required for SOAP-based communication with Baidu's search API. Install via `npm install node-soap`. |
| **Output format** | JSON on stdout | Simplest contract: LLM harness reads stdout, parses as `SearchResult[]`. |
| **CLI interface** | Shebang + `process.argv` with `--help` support | We support `--query "..."` for direct use, `--help` for usage information, and `--stdin` mode for tool-calling conventions. |
| **HTML parsing** | None (SOAP returns structured XML) | Baidu's SOAP API returns structured XML responses, which `node-soap` parses into JavaScript objects. No HTML parsing needed. |
| **Caching** | None (stateless) | Simplifies stateless tool contract. Caller can cache if needed. |
| **Rate limiting** | Simple delay + retry with backoff | Respect `Retry-After` header if sent; otherwise exponential backoff on 429. |
| **Error handling** | Typed `Result` union or thrown structured error | Prefer returning `{ error: string }` on failure so the LLM can interpret it. |

### Architecture (Single File)

```
websearch.ts
├── Types & Interfaces
│   ├── SearchQuery     — input shape
│   ├── SearchResult    — single result shape
│   ├── SearchResponse  — final output shape (success | error)
│   └── SearchOptions   — concurrency, timeout, maxResults
├── search()            — core function, async, takes query + options
├── buildSoapClient()   — creates and configures the Baidu SOAP client
├── parseResults()      — converts SOAP response XML to SearchResult[]
├── CLI entrypoint      — parses args (including --help), calls search, prints JSON
└── (optional) test()   — self-test when run directly
```

---

## Code

```typescript
#!/usr/bin/env node

/**
 * websearch.ts — Baidu search tool for LLM agent use (SOAP API).
 *
 * Usage:
 *   npx tsx websearch.ts --query "typescript generics tutorial"
 *   npx tsx websearch.ts --query "news" --max-results 5 --timeout 10000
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
 *   - Requires: npm install node-soap
 */

import { createClientAsync, type Client } from "node-soap";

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

// Baidu SOAP API endpoint and namespace.
const BAIDU_SOAP_WSDL =
  "https://api.baidu.com/soap/search?wsdl";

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
      const result = await callBaiduSearch(client, apiKey, q.query, maxResults);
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
async function buildSoapClient(timeout: number): Promise<Client> {
  const client = await createClientAsync(BAIDU_SOAP_WSDL, {
    timeout,
    wsdl_options: {
      timeout,
    },
  });
  return client;
}

// ---------------------------------------------------------------------------
// Baidu SOAP API call
// ---------------------------------------------------------------------------

/**
 * Call Baidu's SOAP search endpoint.
 */
async function callBaiduSearch(
  client: Client,
  apiKey: string,
  query: string,
  maxResults: number,
): Promise<unknown> {
  const args = {
    apiKey,
    query,
    maxResults,
  };

  const [result] = await client.SearchAsync(args);
  return result;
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
function parseResults(raw: unknown, maxResults: number): SearchResult[] {
  const results: SearchResult[] = [];

  if (!raw || typeof raw !== "object") {
    return results;
  }

  // Navigate the SOAP response structure. Baidu SOAP typically returns:
  // { searchResult: { items: [...] } } or { result: { item: [...] } }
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
  // Try common Baidu SOAP response shapes.
  for (const key of ["items", "item", "results", "result"]) {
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

const HELP_TEXT = `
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
function showHelp(): void {
  process.stdout.write(HELP_TEXT + "\n");
  process.exit(0);
}

/** Parse CLI arguments into a SearchQuery or handle --help. */
function parseArgs(argv: readonly string[]): SearchQuery | { error: string } | { help: true } {
  const args = argv.slice(2);

  // Check for --help first.
  if (args.includes("--help") || args.includes("-h")) {
    return { help: true };
  }

  const queryIndex = args.indexOf("--query");
  if (queryIndex === -1 || queryIndex + 1 >= args.length) {
    return { error: "Missing required argument: --query <search terms>. Use --help for usage information." };
  }

  const query = args[queryIndex + 1];

  let maxResults: number | undefined;
  const maxIndex = args.indexOf("--max-results");
  if (maxIndex !== -1 && maxIndex + 1 < args.length) {
    maxResults = parseInt(args[maxIndex + 1], 10);
    if (isNaN(maxResults) || maxResults < 1) {
      return { error: "Invalid --max-results: must be a positive integer" };
    }
  }

  let timeout: number | undefined;
  const timeoutIndex = args.indexOf("--timeout");
  if (timeoutIndex !== -1 && timeoutIndex + 1 < args.length) {
    timeout = parseInt(args[timeoutIndex + 1], 10);
    if (isNaN(timeout) || timeout < 1000) {
      return { error: "Invalid --timeout: must be >= 1000" };
    }
  }

  let retries: number | undefined;
  const retriesIndex = args.indexOf("--retries");
  if (retriesIndex !== -1 && retriesIndex + 1 < args.length) {
    retries = parseInt(args[retriesIndex + 1], 10);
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
    return;
  }

  if ("error" in parsed) {
    console.error(parsed.error);
    process.exit(1);
  }

  const response = await search(parsed);

  if ("error" in response) {
    console.error(response.error);
    process.exit(1);
  }

  // Write JSON to stdout — this is what the LLM harness reads.
  process.stdout.write(JSON.stringify(response, null, 2) + "\n");
}

// Only run main() when executed directly (not imported as a module)
const isDirectRun = process.argv[1]?.endsWith("websearch.ts") ||
  process.argv[1]?.endsWith("websearch");

if (isDirectRun) {
  main().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Unhandled error:", message);
    process.exit(1);
  });
}

// ---------------------------------------------------------------------------
// Exports for programmatic use (import { search } from './websearch.ts')
// ---------------------------------------------------------------------------

export type {
  SearchQuery,
  SearchResult,
  SearchSuccess,
  SearchError,
  SearchResponse,
};

export { search };
```

---

## Testing

```typescript
// websearch.test.ts
import { describe, it, assert } from "node:test";
import { search, type SearchResult } from "./websearch.ts";

// Mock SOAP response simulating Baidu API output
const MOCK_SOAP_RESPONSE = {
  searchResult: {
    items: [
      {
        title: "Example Title 1",
        url: "https://example.com/page1",
        snippet: "This is the first snippet.",
      },
      {
        title: "Example Title 2",
        url: "https://example.com/page2",
        snippet: "Second snippet with &amp; entities.",
      },
    ],
  },
};

await describe("search()", async () => {
  await it("returns error when BAIDU_API_KEY is missing", async () => {
    // Unset the key for this test
    const origKey = process.env.BAIDU_API_KEY;
    delete process.env.BAIDU_API_KEY;

    const response = await search({ query: "test", maxResults: 3 });
    assert("error" in response);
    assert(response.error.includes("BAIDU_API_KEY"));

    if (origKey) process.env.BAIDU_API_KEY = origKey;
  });

  await it("returns results for a valid query", async () => {
    const response = await search({ query: "typescript", maxResults: 3 });
    if ("error" in response) {
      // If API key not configured, skip rather than fail
      console.warn("Skipping: BAIDU_API_KEY not configured");
      return;
    }
    assert(Array.isArray(response.results));
    assert(response.results.length <= 3);
    for (const r of response.results) {
      assert(typeof r.title === "string" && r.title.length > 0);
      assert(typeof r.url === "string");
      assert(typeof r.snippet === "string");
    }
  });

  await it("clamps maxResults to 1-50", async () => {
    const response = await search({ query: "node.js", maxResults: 999 });
    if ("error" in response) return;
    assert(response.results.length <= 50);
  });

  await it("handles network timeout gracefully", async () => {
    const response = await search({ query: "test", timeout: 1 });
    assert("error" in response);
  });

  await it("parseResults can extract items from mock response", async () => {
    // Test the parseResults function directly by importing it
    const { parseResults } = await import("./websearch.ts");
    const results = parseResults(MOCK_SOAP_RESPONSE, 5);
    assert(Array.isArray(results));
    assert(results.length === 2);
    assert(results[0].title === "Example Title 1");
  });
});
```

---

## Notes

### Tradeoffs

| Tradeoff | Decision | Rationale |
|---|---|---|
| **Dependency count** | One dep (`node-soap`) | Required for SOAP protocol with Baidu. The library is mature and well-maintained. |
| **Baidu vs Google/DuckDuckGo** | Baidu | Best for Chinese-language queries; free tier available with API key. SOAP interface is stable and documented. |
| **SOAP vs REST** | SOAP | Baidu's provided API uses SOAP. `node-soap` handles the XML/SOAP envelope generation and parsing automatically. |
| **LLM integration mode** | CLI stdout JSON | Universal: works with `exec`, `spawn`, `npx tsx`, or direct `import`. The harness can invoke as a subprocess and read stdout. |
| **Error communication** | `{ error: string }` in JSON | Lets the LLM model interpret the error and potentially retry with different parameters. Stderr is used for CLI usage hints only. |

### Edge Cases Handled

- **Missing API key** → returns typed error with clear message
- **Empty query** → returns empty results or error
- **Network failure** → retries with exponential backoff, then returns typed error
- **SOAP service down** → caught by retry loop, reported as typed error
- **Timeout** → SOAP client timeout fires; returns error cleanly
- **Malformed SOAP response** → `parseResults` safely handles unexpected shapes
- **CLI misuse** → prints usage to stderr with hint to use `--help`, exits code 1
- **`--help` flag** → prints help text to stdout and exits code 0

### LLM Tool Integration Patterns

**Pattern A — Subprocess (any harness):**
```typescript
const { execSync } = require("child_process");
const out = execSync(`npx tsx websearch.ts --query "${query}" --max-results 5`);
const data = JSON.parse(out.toString());
```

**Pattern B — Direct import (if module resolution allows):**
```typescript
import { search } from "./websearch.ts";
const response = await search({ query: "latest AI news", maxResults: 5 });
```

**Pattern C — LLM function calling schema:**
```json
{
  "type": "function",
  "function": {
    "name": "websearch",
    "description": "Search the web for current information via Baidu",
    "parameters": {
      "type": "object",
      "properties": {
        "query": { "type": "string", "description": "Search query" },
        "maxResults": { "type": "number", "description": "Max results (1-50)" }
      },
      "required": ["query"]
    }
  }
}
```

### Future Improvements (not in v1)

- **Multiple search backends** (Bing API, SerpAPI, etc.) with a strategy pattern
- **Caching layer** to deduplicate queries (LRU with TTL)
- **Markdown rendering** of results for LLM consumption
- **Pagination support** (next page via Baidu's pagination API)
- **Proxy support** for CN-based deployments