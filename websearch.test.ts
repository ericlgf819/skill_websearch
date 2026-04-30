/**
 * websearch.test.ts — Tests for the websearch module.
 *
 * Covers:
 * - Missing API key error
 * - Argument parsing (--help, --query, --max-results, --timeout, --retries)
 * - Result parsing from various SOAP response shapes
 * - Edge cases: empty results, malformed responses, clamping behaviour
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  search,
  parseArgs,
  parseResults,
  HELP_TEXT,
  type SearchQuery,
  type SearchResult,
} from "./websearch.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Preserve original env so we can restore it. */
const ORIGINAL_ENV = { ...process.env };

/** Build a mock Baidu SOAP response shape. */
function makeMockSoapResponse(
  items: Array<{
    title?: string;
    url?: string;
    snippet?: string;
    Url?: string;
    link?: string;
    Link?: string;
    Abstract?: string;
  }>,
): unknown {
  return {
    result: {
      items: items.map((item) => ({
        title: item.title ?? "",
        Url: item.url ?? item.Url ?? item.link ?? item.Link ?? "",
        snippet: item.snippet ?? item.Abstract ?? "",
      })),
    },
  };
}

// ---------------------------------------------------------------------------
// Tests — API key validation
// ---------------------------------------------------------------------------

describe("search() — API key validation", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    delete process.env.BAIDU_API_KEY;
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("returns an error when BAIDU_API_KEY is not set", async () => {
    const response = await search({ query: "test" });
    expect("error" in response).toBe(true);
    if ("error" in response) {
      expect(response.error).toContain("BAIDU_API_KEY");
    }
  });

  it("does not crash when BAIDU_API_KEY is set (network may fail gracefully)", async () => {
    process.env.BAIDU_API_KEY = "test-key-123";
    const response = await search({
      query: "typescript",
      maxResults: 3,
      timeout: 2000,
      retries: 0,
    });
    // Should never return "API key not set" error.
    expect(
      "error" in response && response.error.includes("BAIDU_API_KEY"),
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Tests — parameter clamping and defaults
// ---------------------------------------------------------------------------

describe("search() — parameter clamping and defaults", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV, BAIDU_API_KEY: "dummy-key" };
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("accepts valid parameters without crashing", async () => {
    const response = await search({
      query: "hello world",
      maxResults: 10,
      timeout: 5000,
      retries: 1,
    });
    expect(response).toBeDefined();
  });

  it("clamps maxResults above 50 without crashing", async () => {
    const response = await search({
      query: "test",
      maxResults: 999,
      timeout: 1000,
      retries: 0,
    });
    expect(response).toBeDefined();
  });

  it("clamps maxResults below 1 without crashing", async () => {
    const response = await search({
      query: "test",
      maxResults: 0,
      timeout: 1000,
      retries: 0,
    });
    expect(response).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Tests — parseResults internal logic
// ---------------------------------------------------------------------------

describe("parseResults()", () => {
  it("parses a standard Baidu SOAP response shape", () => {
    const response = makeMockSoapResponse([
      { title: "First", url: "https://a.com", snippet: "Snippet A" },
      { title: "Second", url: "https://b.com", snippet: "Snippet B" },
    ]);

    const results = parseResults(response, 10);
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      title: "First",
      url: "https://a.com",
      snippet: "Snippet A",
    });
    expect(results[1]).toEqual({
      title: "Second",
      url: "https://b.com",
      snippet: "Snippet B",
    });
  });

  it("returns empty array for null / undefined / non-object input", () => {
    expect(parseResults(null, 10)).toEqual([]);
    expect(parseResults(undefined, 10)).toEqual([]);
    expect(parseResults("string", 10)).toEqual([]);
    expect(parseResults(42, 10)).toEqual([]);
  });

  it("returns empty array when no items key is found", () => {
    expect(parseResults({ noResults: true }, 10)).toEqual([]);
    expect(parseResults({ results: "not-an-array" }, 10)).toEqual([]);
  });

  it("respects maxResults limit", () => {
    const response = makeMockSoapResponse(
      Array.from({ length: 10 }, (_, i) => ({
        title: `Item ${i + 1}`,
        url: `https://example.com/${i + 1}`,
        snippet: `Snippet ${i + 1}`,
      })),
    );

    const results = parseResults(response, 3);
    expect(results).toHaveLength(3);
    expect(results[0]?.title).toBe("Item 1");
    expect(results[2]?.title).toBe("Item 3");
  });

  it("skips items with empty title and url", () => {
    const response = makeMockSoapResponse([
      { title: "", url: "" },
      { title: "Valid", url: "https://valid.com", snippet: "Real" },
    ]);

    const results = parseResults(response, 10);
    expect(results).toHaveLength(1);
    expect(results[0]?.title).toBe("Valid");
  });

  it("handles nested item structure (result.items)", () => {
    const alternateShape = {
      result: {
        items: [
          { title: "Alt A", url: "https://alt.a", snippet: "Alt Snippet A" },
          { title: "Alt B", url: "https://alt.b", snippet: "Alt Snippet B" },
        ],
      },
    };

    const results = parseResults(alternateShape, 10);
    expect(results).toHaveLength(2);
    expect(results[0]?.title).toBe("Alt A");
  });

  it("reads alternate field names (Url, link, Link, Abstract)", () => {
    const response = {
      results: [
        { Title: "Title A", Link: "https://link.a", Abstract: "Abstract A" },
        { title: "Title B", link: "https://link.b", abstract: "Abstract B" },
      ],
    };

    const results = parseResults(response, 10);
    // First item: Title -> title, Link -> url, Abstract -> snippet
    expect(results[0]).toEqual({
      title: "Title A",
      url: "https://link.a",
      snippet: "Abstract A",
    });
    // Second item: title -> title, link -> url, abstract -> snippet
    expect(results[1]).toEqual({
      title: "Title B",
      url: "https://link.b",
      snippet: "Abstract B",
    });
  });
});

// ---------------------------------------------------------------------------
// Tests — CLI argument parsing
// ---------------------------------------------------------------------------

describe("parseArgs()", () => {
  it("returns help: true for --help flag", () => {
    const result = parseArgs(["node", "websearch.ts", "--help"]);
    expect("help" in result).toBe(true);

    const resultH = parseArgs(["node", "websearch.ts", "-h"]);
    expect("help" in resultH).toBe(true);
  });

  it("parses --query correctly", () => {
    const result = parseArgs(["node", "websearch.ts", "--query", "hello world"]);
    expect("error" in result).toBe(false);
    if (!("error" in result) && !("help" in result)) {
      expect(result.query).toBe("hello world");
    }
  });

  it("returns error when --query is missing", () => {
    const result = parseArgs(["node", "websearch.ts"]);
    expect("error" in result).toBe(true);
    if ("error" in result) {
      expect(result.error).toContain("--query");
    }
  });

  it("returns error when --query has no value", () => {
    const result = parseArgs(["node", "websearch.ts", "--query"]);
    expect("error" in result).toBe(true);
  });

  it("parses --max-results, --timeout, --retries", () => {
    const result = parseArgs([
      "node",
      "websearch.ts",
      "--query",
      "test",
      "--max-results",
      "5",
      "--timeout",
      "10000",
      "--retries",
      "3",
    ]);
    expect("error" in result).toBe(false);
    if (!("error" in result) && !("help" in result)) {
      expect(result.maxResults).toBe(5);
      expect(result.timeout).toBe(10000);
      expect(result.retries).toBe(3);
    }
  });

  it("returns error for invalid --max-results", () => {
    const result = parseArgs([
      "node",
      "websearch.ts",
      "--query",
      "test",
      "--max-results",
      "abc",
    ]);
    expect("error" in result).toBe(true);
  });

  it("returns error for --max-results < 1", () => {
    const result = parseArgs([
      "node",
      "websearch.ts",
      "--query",
      "test",
      "--max-results",
      "0",
    ]);
    expect("error" in result).toBe(true);
  });

  it("returns error for --timeout < 1000", () => {
    const result = parseArgs([
      "node",
      "websearch.ts",
      "--query",
      "test",
      "--timeout",
      "500",
    ]);
    expect("error" in result).toBe(true);
  });

  it("returns error for invalid --timeout", () => {
    const result = parseArgs([
      "node",
      "websearch.ts",
      "--query",
      "test",
      "--timeout",
      "not-a-number",
    ]);
    expect("error" in result).toBe(true);
  });

  it("returns error for negative --retries", () => {
    const result = parseArgs([
      "node",
      "websearch.ts",
      "--query",
      "test",
      "--retries",
      "-1",
    ]);
    expect("error" in result).toBe(true);
  });

  it("allows --retries 0", () => {
    const result = parseArgs([
      "node",
      "websearch.ts",
      "--query",
      "test",
      "--retries",
      "0",
    ]);
    expect("error" in result).toBe(false);
    if (!("error" in result) && !("help" in result)) {
      expect(result.retries).toBe(0);
    }
  });
});

// ---------------------------------------------------------------------------
// Tests — HELP_TEXT constant
// ---------------------------------------------------------------------------

describe("HELP_TEXT", () => {
  it("contains key sections", () => {
    expect(HELP_TEXT).toContain("websearch.ts");
    expect(HELP_TEXT).toContain("--query");
    expect(HELP_TEXT).toContain("--help");
    expect(HELP_TEXT).toContain("BAIDU_API_KEY");
    expect(HELP_TEXT).toContain("USAGE");
    expect(HELP_TEXT).toContain("OPTIONS");
    expect(HELP_TEXT).toContain("ENVIRONMENT");
    expect(HELP_TEXT).toContain("EXAMPLES");
  });
});