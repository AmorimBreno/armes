# Conferir busca web na OpenRouter

## Pedido

Read https://openrouter.ai/docs/guides/features/plugins/web-search and https://openrouter.ai/docs/guides/features/server-tools/web-search (if one URL fails, look for the equivalent page linked from https://openrouter.ai/docs). Answer precisely: (1) Is the `plugins: [{id: "web", ...}]` parameter on /api/v1/chat/completions marked deprecated? Exact status and any shutdown date. (2) What is the current recommended way: the exact request JSON for the server tool (type string, parameters such as engine, max_results, max_total_results, allowed/excluded domains), and whether it works on /api/v1/chat/completions. (3) Response format: where the citations come (message.annotations, url_citation fields: url, title, content, start_index, end_index) for both ways. (4) Pricing for the exa engine and others for both ways, and how cost shows up in `usage` (e.g. usage.cost, usage.server_tool_use.web_search_requests). (5) With the server tool, does the model decide whether to search, and is there a way to force it (tool_choice)? Keep it short, with short quotes under 15 words where the wording matters, and give the URL for each fact.

## Entrega do agente

Sources read (both HTTP 200): https://openrouter.ai/docs/guides/features/plugins/web-search (plugin page, "P") and https://openrouter.ai/docs/guides/features/server-tools/web-search (server tool page, "S"). Both are non-preapproved sources, so quotes are short and everything else is paraphrased. Neither page gives a shutdown date.

(1) Deprecation of `plugins: [{id: "web"}]`
- S says the plugin and the `:online` variant "are deprecated. Use the `openrouter:web_search` server tool instead." Source: S, "Migrating from the Web Search Plugin" section.
- P does not use the word "deprecated." It only has a note, "Try Web Search Server Tool," saying the server tool gives the model control over when to search.
- No sunset or shutdown date appears on either page.

(2) Recommended way: server tool
- Tool entry: `{ "type": "openrouter:web_search" }`, with an optional `"parameters"` object.
- Example request (S, Quick Start and Configuration):
```
{
  "model": "openai/gpt-5.2",
  "input": "...",
  "tools": [{ "type": "openrouter:web_search", "parameters": {
    "engine": "exa", "max_results": 5, "max_total_results": 20,
    "search_context_size": "medium",
    "allowed_domains": ["example.com"], "excluded_domains": ["reddit.com"] } }]
}
```
- Parameters on S:
  - `engine`: `auto` (default), `native`, `exa`, `firecrawl`, `parallel`, `perplexity`.
  - `mode`: engine-specific (Exa: `instant`, `fast`, `auto`, `deep-lite`, `deep`, `deep-reasoning`).
  - `max_results`: 1–25, default 5.
  - `max_uses`: caps searches per request.
  - `max_total_results`: caps total results across all searches.
  - `search_context_size`: `low`, `medium`, `high`.
  - `max_characters`: 1–100,000.
  - `user_location`, `allowed_domains`, `excluded_domains`, `x_search`, `allow_uncapped_native`.
  - The tool also accepts the plugin names `include_domains` and `exclude_domains`.
- Whether it works on `/api/v1/chat/completions`: not stated. Every S example uses `https://openrouter.ai/api/v1/responses` with an `input` field. Neither page mentions chat completions for the tool. Treat it as unconfirmed.
- Plugin form for chat completions (P): `"plugins": [{"id": "web", "engine": "...", "max_results": 1, "include_domains": [...], "exclude_domains": [...]}]`. P's example is a chat-style request with `model` and `plugins`, and P says `max_results` defaults to 5.

(3) Citations
- Plugin (P): `message.annotations[]`, each with `"type": "url_citation"` and `url_citation: {url, title, content, start_index, end_index}`. P says these follow the OpenAI Chat Completion Message annotation schema. `content` is "Added by OpenRouter if available."
- Server tool (S): the Exa section says excerpts "are surfaced to API callers via `url_citation` annotations." The examples only show `output` items and `output_text`, with no annotation example. The exact annotation location on `/responses` is not documented.
- Both pages cite the `url_citation` format. Only P gives the full field layout.

(4) Pricing and usage
- Exa, same on both pages: Instant/Fast/Auto $0.007 per request; Deep Lite/Deep $0.012; Deep Reasoning $0.015. Up to 10 results included, then $0.001 per extra result.
- Parallel, same on both pages: Turbo/Fast $0.001 per request (P's table says "$1 per 1,000"); Basic/Advanced $0.005 per request. Up to 10 results included, then $0.001 per extra result.
- Perplexity: $0.005 per request (both pages).
- Firecrawl: $0.005 per search plus $0.0125 per returned result (both pages).
- Native: passed through from the provider (both pages link to OpenAI, Anthropic, Google, Perplexity, and SpaceXSI pricing).
- Cost in `usage`:
  - S documents `usage.server_tool_use_details` (not `server_tool_use`) with `web_search_requests`, `tool_calls_requested`, `tool_calls_executed`. S warns not to add `tool_calls_requested` and `web_search_requests` together, since native search may report only `web_search_requests`.
  - Neither page documents `usage.cost` or a `server_tool_use` object.

(5) Model decides, and forcing
- Server tool: yes. S says "the model decides whether a web search is needed and generates a search query," and it may search 0 to N times.
- Plugin: always searches once per request (S migration table, "Always searches once").
- `tool_choice`: neither page mentions it. There is no documented way to force a search. Limits available: `max_uses` (per-request cap), `max_total_results`, and top-level `max_tool_calls` (default and maximum 30). S says `max_uses` caps searches but does not force one.

Sources: https://openrouter.ai/docs/guides/features/plugins/web-search and https://openrouter.ai/docs/guides/features/server-tools/web-search (the Exa and Parallel pricing tables, the migration table, and the usage section are on the server tool page).
