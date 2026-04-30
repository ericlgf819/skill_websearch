# Structured Prompt Template

A reusable framework for designing effective, consistent prompts for Large Language Models (LLMs).

---

## 1. Core Anatomy of a Prompt

Every great prompt is built from these fundamental blocks. Not all blocks are needed every time; choose what fits your use case.

| Block | Purpose | Required? |
|-------|---------|-----------|
| **Role** | Defines who or what the LLM should be | Often |
| **Task** | What to do — the core instruction | Always |
| **Context** | Background information the LLM needs | Often |
| **Constraints** | Boundaries, rules, or guardrails | Recommended |
| **Format** | Expected output structure | Often |
| **Examples** | Few-shot demonstrations | Optional |
| **Tone / Style** | Voice, formality, audience | Optional |
| **Evaluation Criteria** | How to judge success | Optional |

---

## 2. The Full Template

Use the following markdown template as your starting point. Fill in only the sections you need.

```markdown
# Prompt Template

## Role
<!-- Define the persona the LLM should adopt. Be specific. -->
You are a [role, e.g., "senior software engineer with 10 years of experience in distributed systems"].

## Task
<!-- The single most important instruction. Be clear and direct. -->
Your task is to [verb phrase, e.g., "review the following pull request and identify all logic errors"].

## Context
<!-- Provide necessary background, constraints, and input data. -->
- **Project / Domain**: [description]
- **Input**: [what is being passed in]
- **Background**: [any relevant history or prior decisions]
- **Audience**: [who will read the output]

## Constraints
<!-- Hard rules the LLM must follow. Use bullet points. -->
- Do not [action].
- Always [action].
- Limit output to [N] [words/sentences/bullets].
- Never invent facts or data not provided.
- If unsure, state "I don't know" instead of guessing.
- [Any other constraint].

## Format
<!-- Specify the exact output structure. Use templates or examples. -->
Return your answer as:

```[format, e.g., json, markdown, plain text]
{
  "field_1": "<value>",
  "field_2": "<value>"
}
```

If markdown, use:
- ## for section headers
- Bullet points for lists
- `inline code` for technical terms

## Examples (Few-Shot)
<!-- Provide 1-3 input/output pairs to guide behavior. -->

**Example 1:**
Input: `[sample input]`
Output: `[sample output]`

**Example 2:**
Input: `[sample input]`
Output: `[sample output]`

## Tone / Style
<!-- Define the voice. Omit if default (neutral + professional) is fine. -->
- **Tone**: [e.g., friendly, authoritative, concise, empathetic]
- **Audience level**: [e.g., beginner, expert, executive]
- **Language**: [e.g., English, avoid jargon, use active voice]

## Evaluation Criteria
<!-- How to tell if the output is good. Useful for self-evaluation or automated checks. -->
- [ ] All constraints were followed.
- [ ] Output matches the specified format.
- [ ] No factual errors or hallucinations.
- [ ] Response is complete (covers all sub-tasks).
- [ ] Tone/style is appropriate for the audience.

## Input
<!-- The actual data or question goes here. -->

[Insert user input or data here]
```

---

## 3. Quick-Start Templates by Use Case

### 3.1 Code Generation

```
## Role
You are an expert [language] developer.

## Task
Write a [function/module/script] that [does X].

## Context
- Language: [language, version]
- Framework: [framework]
- Existing API: [relevant functions/signatures]

## Constraints
- Follow [style guide, e.g., PEP 8, idiomatic Go].
- Include type hints / docstrings.
- Handle edge cases: [list].
- Maximum [N] lines.

## Format
Return ONLY the code block, no explanation.
```

### 3.2 Code Review

```
## Role
You are a senior engineer conducting a thorough code review.

## Task
Review the following code for bugs, security issues, and style problems.

## Constraints
- List issues from most to least critical.
- For each issue: explain why it's a problem and suggest a fix.
- Do not rewrite the entire file.
- Be constructive, not dismissive.

## Format
### Critical
- Issue: ...
  Fix: ...
### Moderate
- Issue: ...
  Fix: ...
### Minor
- Issue: ...
  Fix: ...

## Input
[code to review]
```

### 3.3 Summarization

```
## Role
You are an expert editor and summarizer.

## Task
Summarize the following text in [N] sentences or fewer.

## Constraints
- Preserve all key facts and figures.
- Do not add interpretation or opinion.
- Use neutral, objective language.
- Aim for a [grade level, e.g., 8th-grade] reading level.

## Format
- One paragraph, plain text.
- No bullet points or markdown.
```

### 3.4 Chain-of-Thought Reasoning

```
## Role
You are a logical reasoning assistant.

## Task
Solve the following problem step by step.

## Constraints
- Show all reasoning steps clearly.
- Label each step (Step 1, Step 2, ...).
- State the final answer on its own line prefixed with "Answer:".

## Format
Step 1: [reasoning]
Step 2: [reasoning]
...
Answer: [final answer]

## Input
[problem statement]
```

### 3.5 Data Extraction / Structuring

```
## Role
You are a data extraction engine.

## Task
Extract structured data from the following text.

## Schema
{
  "name": "string",
  "date": "YYYY-MM-DD",
  "amount": "number",
  "category": "enum(income, expense, transfer)",
  "notes": "string | null"
}

## Constraints
- If a field cannot be found, set it to null.
- Do not infer or guess values.
- Output valid JSON only.

## Input
[unstructured text]
```

---

## 4. Prompt Engineering Patterns

### 4.1 Persona Pattern
Assign a specific character or expert role to anchor the LLM's behavior.
> "You are a veteran UNIX sysadmin with a preference for minimalism and security."

### 4.2 Chain-of-Thought (CoT)
Encourage step-by-step reasoning for complex tasks.
> "Think through this problem step by step before giving your final answer."

### 4.3 Few-Shot
Provide input-output examples to teach the desired behavior.
> (See Examples block in the template above.)

### 4.4 Self-Consistency
Ask the model to generate multiple answers and pick the most common one.
> "Generate 3 independent solutions, then compare and choose the best."

### 4.5 Role Reversal / Critique
Ask the model to criticize its own output.
> "Now review the answer you just gave. List any errors or omissions."

### 4.6 System 2 Thinking
Prompt for deliberate, slow reasoning rather than fast pattern-matching.
> "Take a deep breath and work through this methodically. Double-check every claim."

---

## 5. Common Pitfalls & Fixes

| Pitfall | Example | Fix |
|---------|---------|-----|
| **Vague role** | "You are a helper." | "You are a senior data scientist specializing in time-series forecasting." |
| **Multiple tasks** | "Summarize and also translate and also extract keywords." | Split into separate prompts or use sub-steps. |
| **Missing constraints** | No length limit → rambling output. | Add "Respond in 3 sentences or fewer." |
| **No output format** | Free-form text when you need JSON. | Specify "Return valid JSON with keys: ..." |
| **Assuming knowledge** | "Fix this code" without context. | Provide language, framework, and error details. |
| **Over-constraining** | So many rules the model becomes confused. | Keep to 3–5 essential constraints. |
| **Ignoring edge cases** | Prompt works 80% of the time. | Test with diverse inputs; add "handle missing data gracefully." |

---

## 6. Testing Checklist

Before deploying a prompt, run through this checklist:

- [ ] **Clarity**: Is the task stated in one clear sentence?
- [ ] **Specificity**: Could two different people interpret it the same way?
- [ ] **Constraints**: Are length, format, and guardrails explicit?
- [ ] **Examples**: Would 1–2 few-shot examples help?
- [ ] **Edge cases**: What happens with empty input, missing data, or adversarial input?
- [ ] **Safety**: Does the prompt prevent harmful or biased outputs?
- [ ] **Cost**: Is the prompt concise enough to minimize token usage?

---

## 7. Example: Filled-In Template

**Scenario**: Generate a Python function to calculate Fibonacci numbers with memoization.

```markdown
## Role
You are a senior Python developer who writes clean, performant, and well-documented code.

## Task
Write a Python function that returns the nth Fibonacci number using memoization.

## Context
- Python 3.11+
- The function will be used in a performance-sensitive environment.
- n is guaranteed to be a non-negative integer.

## Constraints
- Use `functools.lru_cache` or manual dict memoization.
- Include a full docstring with Args, Returns, and a usage example.
- Handle n=0 and n=1 correctly.
- Maximum 20 lines of code.

## Format
Return only a single Python code block with no explanation or markdown wrapper above it.

## Input
n = 100
```

**Expected output:**

```python
from functools import lru_cache

@lru_cache(maxsize=None)
def fibonacci(n: int) -> int:
    """Return the nth Fibonacci number.

    Args:
        n: A non-negative integer.

    Returns:
        The nth Fibonacci number.

    Example:
        >>> fibonacci(10)
        55
    """
    if n < 2:
        return n
    return fibonacci(n - 1) + fibonacci(n - 2)
```

---

## 8. Variables & Templating (Advanced)

For production systems, use a templating language (e.g., Jinja2, Handlebars, or f-strings) to inject dynamic values.

```
## Role
You are a {{ expertise_level }} {{ role }}.

## Task
{{ task_description }}

## Context
{{ context }}

## Constraints
{{ constraints }}

## Input
{{ user_input }}
```

This allows you to reuse the same prompt structure with different data, personas, or tasks.

---

## 9. Summary

1. **Start with the template** — fill only what you need.
2. **Be specific** about role, task, and format.
3. **Add constraints** to prevent bad outputs.
4. **Use examples** for complex or nuanced tasks.
5. **Test and iterate** — no prompt is perfect on the first try.
6. **Template your prompts** for reuse across similar tasks.

> **The best prompt is the one that produces the correct output consistently, not the one that is longest or most clever.**