# websearch.ts — Baidu SOAP Search Tool for LLM Agents

A single-file TypeScript tool that wraps Baidu's SOAP search API and returns structured JSON results. Designed for LLM agent harnesses that invoke tools via subprocess (`npx tsx`) or direct import.

## Features

- **Zero-config CLI** — `npx tsx websearch.ts --query "your search"` → JSON on stdout
- **Structured output** — `{ results: [{ title, url, snippet }] }` or `{ error: "..." }`
- **Retry with exponential backoff** — configurable attempts (default 2)
- **Timeout control** — request-level timeout via `AbortController` (Node 20+)
- **Type-safe** — strict TypeScript, no `any`, full type exports
- **Resilient parsing** — handles varied Baidu SOAP response shapes and field name casing

## Requirements

- Node.js >= 20
- A Baidu search API key (set as `BAIDU_API_KEY` environment variable)

## Installation

```bash
npm install soap
```

TypeScript types are bundled with the `soap` package.

## Usage

### CLI

```bash
# Basic search
BAIDU_API_KEY=your_key npx tsx websearch.ts --query "typescript generics"

# With options
BAIDU_API_KEY=your_key npx tsx websearch.ts \
  --query "latest AI news" \
  --max-results 5 \
  --timeout 10000 \
  --retries 3

# Help
npx tsx websearch.ts --help
```

### Programmatic

```typescript
import { search } from "./websearch.js";

const response = await search({
  query: "typescript patterns",
  maxResults: 5,
  timeout: 8000,
  retries: 2,
});

if ("error" in response) {
  console.error(response.error);
} else {
  for (const result of response.results) {
    console.log(result.title, result.url);
  }
}
```

### LLM Function Calling Schema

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

## API

### `search(q: SearchQuery): Promise<SearchResponse>`

| Param | Type | Default | Description |
|---|---|---|---|
| `query` | `string` | (required) | Search terms |
| `maxResults` | `number` | `10` | Results to return (clamped to 1–50) |
| `timeout` | `number` | `8000` | Request timeout in ms (min 1000) |
| `retries` | `number` | `2` | Retry attempts on failure |

Returns `SearchSuccess` (`{ results: SearchResult[] }`) or `SearchError` (`{ error: string }`).

### `parseArgs(argv: readonly string[]): SearchQuery | { error: string } | { help: true }`

Parses CLI arguments. Exported for testing.

### `parseResults(raw: unknown, maxResults: number): SearchResult[]`

Parses a raw SOAP response into structured results. Exported for testing.

## Project Structure

```
myskill/
├── websearch.ts          # Production code — single file
├── websearch.test.ts     # 24 tests (Vitest)
├── package.json          # ESM, scripts
├── tsconfig.json         # Strict TypeScript config
└── README.md             # This file
```

## Scripts

```bash
npm test          # Run all tests (vitest run)
npm run test:watch  # Watch mode
npx tsc --noEmit  # Type-check without emitting
```

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| **Search backend** | Baidu SOAP API | Free tier, structured XML responses (no HTML parsing), stable WSDL |
| **SOAP library** | [`soap`](https://www.npmjs.com/package/soap) | De facto Node.js SOAP client, TypeScript declarations bundled |
| **Output format** | JSON on stdout | Universal contract — any harness can `exec`/`spawn` and read stdout |
| **Error communication** | `{ error: string }` in JSON | LLM can interpret the error and potentially retry |
| **Timeout** | `AbortController` | Node 20+ native; no library dependency needed |
| **Retry** | Exponential backoff | `2^attempt` seconds delay between retries |

## Edge Cases Handled

- Missing `BAIDU_API_KEY` → typed error
- Network failure → retry with backoff, then typed error
- SOAP service timeout → `AbortController` fires, returns error
- Malformed SOAP response → safe traversal, returns empty results
- Empty query → returns empty results
- CLI misuse → usage hint to stderr, exit code 1
- `--help` → help text to stdout, exit code 0

## License

ISC