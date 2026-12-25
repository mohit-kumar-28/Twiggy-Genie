# MCP Client Setup Guide

## 1. Obtaining a Bearer Token

### Evaluation Token (`POST /api/eval/token`)
Automated evaluations and smoke tests can obtain an isolated bearer token without prior registration:

```bash
curl -s -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

### Personal MCP Bearer Token
Registered users can create and revoke personal tokens in the web app at `/settings/tokens` (which also displays the `/mcp` endpoint, available tools, and a live Test Connection check).

## 2. Official MCP Inspector
1. Start the backend (`npm run dev -w @twiggy-genie/server`).
2. Launch the Inspector:
   ```powershell
   npx @modelcontextprotocol/inspector
   ```
3. Configure:
   - **Transport**: `Streamable HTTP`
   - **URL**: `http://localhost:4000/mcp`
   - **Header**: `Authorization: Bearer <YOUR_TOKEN>`

## 3. Cursor / SDK Clients
Add to `.cursor/mcp.json` (never commit real tokens):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "type": "streamable-http",
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_MCP_BEARER_TOKEN>"
      }
    }
  }
}
```

> [!NOTE]
> Clients that require full OAuth 2.1 dynamic client registration instead of static `Authorization: Bearer` headers (such as certain hosted Claude Desktop connectors) will need an OAuth proxy or local stdio-to-HTTP bridge unless static bearer headers are supported in your client version.

## 4. Standard Ordering Flow
1. `search_restaurants` -> pick an open restaurant ID (`restaurant_id`)
2. `get_menu` -> pick an eligible dish ID (`dish_id`)
3. `add_to_cart` -> add item(s)
4. `view_cart` -> inspect totals and remaining budget
5. `preview_order` -> obtain `confirmation_id` and present summary to user
6. `place_order` -> submit `confirmation_id` (and `additional_confirmation_id` if total `> ₹2,000` after second user approval)
7. `track_order` -> observe `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`
8. `cancel_order` -> cancel while `PLACED` or `ACCEPTED` if requested
