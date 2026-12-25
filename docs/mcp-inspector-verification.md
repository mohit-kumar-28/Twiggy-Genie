# Independent MCP Inspector Verification

## 1. Environment & Version
- **Tool**: Official `@modelcontextprotocol/inspector` (`v2.13.0`), invoked via non-interactive `--cli` mode (`mcp-inspector --cli`).
- **Transport**: Streamable HTTP (`--transport http --server-url <mcp-url>`).
- **Authentication**: Per-user Bearer token from `POST /api/eval/token`, passed via `--header "Authorization: Bearer <token>"`.

## 2. Why `npx @modelcontextprotocol/inspector --help` Timed Out in Phase 11A
- Without `--cli`, `mcp-inspector` defaults to `--web` (interactive browser UI + proxy server) and `npx` also attempted a fresh registry download.
- Pinning `@modelcontextprotocol/inspector@2.13.0` as a devDependency and passing `--cli` enables deterministic, non-interactive protocol verification.

## 3. Verified Commands & Tool Results
Executed via [mcpInspectorVerify.ts](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/server/src/scripts/mcpInspectorVerify.ts):

1. `tools/list`: Discovered all **8** mandatory tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) with **0 schema portability errors**.
2. `search_restaurants` (`open_only=true, limit=2`): Returned `R085` and eligible dish `D2115`.
3. `get_menu` (`restaurant_id=R085`): Returned `20` menu dishes.
4. `view_cart`: Verified initial empty cart (`item_count=0`).
5. `add_to_cart` (`operation=add, dish_id=D2115, quantity=1`): Added item (`item_count=1`).
6. `preview_order`: Returned authoritative preview (`total_paise=40900`) and single-use `confirmation_id`.
7. `place_order` (missing `confirmation_id`): Rejected with MCP `-32602` input validation error (`Required at confirmation_id`).
8. `place_order` (valid `confirmation_id`): Placed simulated order (`status=PLACED`).
9. `track_order`: Returned live status (`PLACED`).
10. `cancel_order`: Cancelled eligible order (`status=CANCELLED`).
