# Twiggy Genie Bonus Features (Phase 12)

```mermaid
flowchart TB
  UI["Web UI (/genie, /groups, /preferences, /discover)"] --> API["Express API + SSE"]
  API --> Pref["12A Preference Memory"]
  API --> Hing["12B Hinglish NLU"]
  UI --> Voice["12C Browser Voice (SR/TTS)"]
  API --> Group["12D Collaborative Group Orders"]
  API --> Ctx["12E IST Meal & Open-Meteo Weather"]
  API --> MCP["MCP Server (/mcp: 8 Mandatory + 3 Additive Tools)"]
```

| Subphase | Feature | Verification Command | Guide |
| --- | --- | --- | --- |
| 12A | Preference Memory & Safe Reorder | `npm run verify:memory` | [preference-memory.md](preference-memory.md) |
| 12B | Hinglish Natural-Language Ordering | `npm run verify:hinglish` | [hinglish.md](hinglish.md) |
| 12C | Voice Ordering & Safety | `npm run verify:voice` | [voice-ordering.md](voice-ordering.md) |
| 12D | Collaborative Group Ordering | `npm run verify:groups` | [group-ordering.md](group-ordering.md) |
| 12E | Time & Weather Recommendations | `npm run verify:context` | [contextual-recommendations.md](contextual-recommendations.md) |
| 12F | Integrated Cross-Feature Bonus Suite | `npm run verify:bonus` | [bonus-demo-script.md](bonus-demo-script.md) |
