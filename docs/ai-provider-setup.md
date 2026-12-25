# AI Provider Setup & Configuration

Twiggy Genie uses the Vercel AI SDK (`ai`) with a common `LlmProvider` interface (`apps/server/src/agent/providers/providerFactory.ts`).

## Supported Providers

| `AI_PROVIDER` | Package | Default `AI_MODEL` | Required Env Var |
| --- | --- | --- | --- |
| `google` (default) | `@ai-sdk/google` | `gemini-2.5-flash` | `GOOGLE_GENERATIVE_AI_API_KEY` |
| `groq` | `@ai-sdk/groq` | `llama-3.3-70b-versatile` | `GROQ_API_KEY` |
| `openrouter` | `@ai-sdk/openai-compatible` | `google/gemini-2.5-flash` | `OPENROUTER_API_KEY` |

Only the selected `AI_PROVIDER` is initialized at runtime. User prompts and tool traces are never sent to unselected providers.

## Verification Commands

- Dry-run configuration check (zero quota used):
  ```powershell
  npm run ai:check -- --dry-run
  ```
- Live minimal connectivity & tool-calling probe:
  ```powershell
  npm run ai:check
  ```

## Quota & Error Classification

`classifyProviderError` maps provider responses into structured codes:
- `AI_PROVIDER_NOT_CONFIGURED` (503) — Missing API key for selected `AI_PROVIDER`
- `AI_PROVIDER_AUTH_FAILED` (401) — Invalid or rejected credential
- `AI_PROVIDER_QUOTA_EXCEEDED` (429) — Daily/free-tier quota exhausted
- `AI_PROVIDER_RATE_LIMITED` (429) — Transient rate limit
- `AI_MODEL_UNAVAILABLE` (502) — Model not found / unsupported
- `AI_PROVIDER_TIMEOUT` (504) — Request exceeded `AI_REQUEST_TIMEOUT_MS`
