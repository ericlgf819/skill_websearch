---
name: websearch
description: >
  Search the web using Bing (cn.bing.com) and fetch cleaned content from any URL.
  No API key required. Uses a local TypeScript script.
tools:
  - name: websearch
    description: Search Bing and return a list of results with title, summary, and URL.
    parameters:
      query:
        type: string
        description: The search query string.
    command: npx tsx {SKILL_DIR}/websearch.ts search "{query}" --json
  - name: websearch_fetch
    description: Fetch a URL and return its cleaned plain text (no HTML, scripts, styles).
    parameters:
      url:
        type: string
        description: The URL to fetch.
    command: npx tsx {SKILL_DIR}/websearch.ts fetch "{url}" --json
---

# WebSearch Skill

This skill provides two tools: `websearch` and `websearch_fetch`. Both are implemented by a single TypeScript script (`websearch.ts`) which must be executed using Node.js 20+ and `tsx`.

## Tool Usage

- **websearch**: Use when the user needs current or real‑time information from the internet.  
  Returns JSON: `[{ "title": "...", "summary": "...", "url": "..." }, ...]`
- **websearch_fetch**: Use when the user provides a URL and wants to read its content.  
  Returns JSON: `{ "content": "..." }`

## Error Handling
If the script fails, it outputs an error message to stderr and exits with code 1. Common reasons:
- No search results found (page structure changed or request blocked)
- HTTP errors (403, 500, etc.)
- Missing required parameters

## Notes
- The script uses `cheerio` to parse HTML. Ensure `cheerio` is installed in the environment.
- The Bing search target is `https://cn.bing.com/search`.
- No API keys, no external services, all logic is local.