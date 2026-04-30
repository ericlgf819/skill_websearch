# WebSearch

A zero-dependency, typed search utility that uses Baidu to find results and fetches plain, human‑readable text from any URL. No API key required.

## Features

- **Search** – Query Baidu and get back structured results (title, summary, URL).
- **Fetch** – Download a web page and strip all tags, scripts, and styles down to clean text.
- **Type‑safe** – Strict TypeScript with explicit return types, no `any`. Type-checked builds pass `strict: true`.
- **Single‑file** – All logic lives in one self‑contained file: `websearch.ts`.
- **CLI interface** – Run directly from the command line with argument parsing and `--help`.
- **JSON output** – Use `--json` flag for machine‑readable results.

## Requirements

- **Node.js** 20 or later (uses global `fetch`).
- **TypeScript** 5.x with `strict: true` (or use `tsx` for direct execution).

## Installation

```bash
git clone <repo-url>
cd websearch
npm install
```

This installs `cheerio` as a production dependency, plus TypeScript, `tsx`, and Vitest as dev dependencies.

## Usage – Programmatic API

```typescript
import { search, fetchPageContent } from './websearch.js';

// Search Baidu
const results = await search('TypeScript best practices');
for (const r of results) {
  console.log(r.title, r.summary, r.url);
}

// Fetch clean text from a URL
const text = await fetchPageContent('https://example.com');
console.log(text);
```

### API Reference

#### `search(query: string): Promise<SearchResult[]>`

Searches Baidu with the given query string.

- **Returns** an array of `SearchResult` objects:
  - `title` – the link title.
  - `summary` – the snippet/abstract.
  - `url` – the target URL (de‑obfuscated when possible).
- **Throws** on HTTP errors (status ≥ 400) or if no results are found (possible CAPTCHA/DOM change).

#### `fetchPageContent(url: string): Promise<string>`

Fetches the content of a URL and returns it as plain, human‑readable text.  
All non‑content elements (`script`, `style`, `noscript`, `iframe`, `svg`, `head`, etc.) are removed; repeated whitespace is collapsed.

- **Throws** on HTTP errors (status ≥ 400) or invalid URLs.

## Usage – CLI

After installing dependencies, you can run the script directly with `tsx`:

```bash
npx tsx websearch.ts search "TypeScript best practices"
npx tsx websearch.ts fetch https://example.com
```

Or make it executable on Unix systems (`chmod +x websearch.ts`) and run:

```bash
./websearch.ts search "news" --json
```

### CLI Help

```
Usage: websearch.ts <command> [options]

Commands:
  search <query>  Search Baidu and display results
  fetch <url>      Fetch a URL and print its cleaned text

Options:
  --json          Output results as JSON
  -h, --help      Show this help text
```

`--json` prints results as formatted JSON instead of human‑readable text.

## Testing

Tests use **Vitest** with global `fetch` mocking. Run:

```bash
npx vitest run
```

Coverage includes:
- Successful search result parsing
- Missing results or blocked page exception
- HTTP error handling
- Text extraction and whitespace normalization
- CLI argument parsing (`parseArgs`) edge cases

## How It Works

1. **Search**: sends a `GET` request to `https://www.baidu.com/s?wd=...` with a realistic `User‑Agent`, parses the HTML using `cheerio`, and extracts titles, summaries, and (de‑obfuscated) URLs from known result containers.
2. **Page Fetch**: downloads a page, loads it into `cheerio`, removes all non‑content tags, and returns the cleaned `body` text.
3. **CLI**: parses `process.argv` to support `search`, `fetch`, and `--help` commands. All errors are written to stderr and the process exits with code 1.

## Limitations & Caveats

- **Anti‑scraping**: Baidu may block frequent requests or return a CAPTCHA. The script uses a common `User‑Agent` header but does not include proxy rotation, request delays, or cookie handling. For production use, consider adding those measures.
- **DOM fragility**: The CSS selectors used (`div.result`, `h3 a`, `.c-abstract`) are based on the current Baidu page structure. If Baidu changes its HTML, parsing may break.
- **Content quality**: `fetchPageContent` extracts all body text, including navigation, footers, and other boilerplate. For higher‑quality content extraction, integrate `@mozilla/readability`.
- **Runtime dependencies**: only `cheerio`. `tsx` is used for direct TypeScript execution during development.

## License

MIT
```