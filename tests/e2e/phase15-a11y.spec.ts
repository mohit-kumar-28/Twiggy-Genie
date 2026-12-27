import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Phase 15 Accessibility (WCAG 2.2 AA) & Performance Metrics", () => {
  test("audits light & dark modes with axe-core and measures navigation timing", async ({
    page
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Run axe + perf sweep once under desktop project");
    test.setTimeout(120_000);

    const perfMetrics: Record<string, { domInteractiveMs: number; loadEventMs: number }> = {};
    const axeSummary: Array<{ route: string; theme: string; seriousOrCritical: number; issues: string[] }> = [];

    const auditRoute = async (route: string, theme: "light" | "dark") => {
      await page.goto(route, { waitUntil: "networkidle" });
      const nav = await page.evaluate(() => {
        const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
        return entry
          ? {
              domInteractiveMs: Math.round(entry.domInteractive),
              loadEventMs: Math.round(entry.loadEventEnd || entry.domContentLoadedEventEnd)
            }
          : { domInteractiveMs: 0, loadEventMs: 0 };
      });
      if (!perfMetrics[route]) perfMetrics[route] = nav;

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();

      const bad = results.violations.filter(
        (v) => v.impact === "critical" || v.impact === "serious"
      );
      axeSummary.push({
        route,
        theme,
        seriousOrCritical: bad.length,
        issues: bad.map((v) => `${v.id} (${v.impact}, nodes=${v.nodes.length})`)
      });
      expect(bad, `Axe serious/critical on ${route} (${theme}): ${JSON.stringify(bad.map((b) => b.id))}`).toEqual([]);
    };

    await auditRoute("/", "light");
    await auditRoute("/login", "light");
    await auditRoute("/register", "light");

    await page.fill("#reg-name", "A11y Verifier");
    await page.fill("#reg-email", `a11y_${Date.now()}@example.com`);
    await page.fill("#reg-password", "TestPassword@123");
    await page.fill("#reg-confirm", "TestPassword@123");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/profile/, { timeout: 12_000 });

    await auditRoute("/discover", "light");
    await auditRoute("/genie", "light");
    await auditRoute("/cart", "light");
    await auditRoute("/profile", "light");

    // Toggle dark mode and re-audit key routes
    await page.getByTestId("theme-toggle-button").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await auditRoute("/discover", "dark");
    await auditRoute("/genie", "dark");

    const reportPath = path.resolve(process.cwd(), "reports/phase15-a11y-perf.json");
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(
      reportPath,
      JSON.stringify({ measuredAt: new Date().toISOString(), axeSummary, perfMetrics }, null, 2)
    );
  });
});

