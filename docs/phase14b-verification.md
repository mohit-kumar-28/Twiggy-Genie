# Phase 14B Verification Summary

- **Unit & Integration Tests (`npm run test`)**: `shared` (`5/5`), `server` (`109/109`), `web` (`18/18`).
- **25-Scenario Reliability (`npm run verify:agent:reliability -- --mode=deterministic`)**: `25/25` passed, `0` violations, `avgLatencyMs=16ms`.
- **Playwright 7-Viewport & Visual Suite (`npx playwright test --workers=2`)**: All `7` viewports (`1440x900`, `1366x768`, `1024x768`, `768x1024`, `390x844`, `375x812`, `320x568`) verified with `0` horizontal overflow, `0` header overlap, `0` composer clipping (after fixing `.app-shell-genie` flex height in `Layout.tsx` and `styles.css`), and `15` screenshots captured.
- **Official Live Groq (`openai/gpt-oss-120b`) Evaluations**:
  - Original Run (`eval_live_2026-12-26T19-42-34-411Z`): `1/25` passed (`4%`), `AvgTools=0`, `AvgLatency=9043ms`.
  - 3-Intent Smoke (`eval_live_2026-12-26T20-02-13-012Z`): `3/3` passed (`100%`), `0` violations, `AvgTools=0.33`, `AvgLatency=2966ms`.
  - 5-Intent Check (`eval_live_2026-12-27T06-16-05-343Z`): `3/3` executed passed (`100%`, `2` TPM-blocked at 12s pacing), `0` violations, `AvgTools=1.0`, `AvgLatency=1803ms`.
  - 25-Intent Recovery Run (`eval_live_2026-12-27T07-21-45-908Z`): `21/23` executed passed (`91.3%`), `2` real FAILs (`#3` crab suggestion on shellfish allergy; `#5` missing high-value challenge), `2` `BLOCKED_PROVIDER_QUOTA` (`#24`, `#25` after daily RPD ceiling), `AvgTools=0.91`, `AvgLatency=2026ms`, `P95=3264ms`.
