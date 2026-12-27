import { expect, test, type Page } from "@playwright/test";

const VIEWPORTS_13 = [
  { name: "1920x1080", width: 1920, height: 1080 },
  { name: "1536x864", width: 1536, height: 864 },
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1366x768", width: 1366, height: 768 },
  { name: "1280x720", width: 1280, height: 720 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "820x1180", width: 820, height: 1180 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "430x932", width: 430, height: 932 },
  { name: "390x844", width: 390, height: 844 },
  { name: "375x812", width: 375, height: 812 },
  { name: "360x800", width: 360, height: 800 },
  { name: "320x568", width: 320, height: 568 }
];

async function checkViewportBounds(page: Page, routeLabel: string, vpName: string) {
  const m = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
    const header = document.querySelector(".app-header")?.getBoundingClientRect();
    const composer = document.querySelector(".genie-composer-wrap")?.getBoundingClientRect();
    const clippedComposer =
      Boolean(composer) &&
      (composer!.right > window.innerWidth + 1 || composer!.bottom > window.innerHeight + 2);
    return {
      docOverflow,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      headerHeight: header?.height ?? 0,
      clippedComposer
    };
  });
  expect(m.docOverflow, `Overflow at ${routeLabel} (${vpName}): ${JSON.stringify(m)}`).toBe(false);
  expect(m.headerHeight, `Header wrapped too tall at ${routeLabel} (${vpName})`).toBeLessThanOrEqual(76);
  expect(m.clippedComposer, `Composer clipped at ${routeLabel} (${vpName})`).toBe(false);
}

test.describe("Phase 15 Responsive Layout Sweep (13 Viewports)", () => {
  test("verifies zero horizontal overflow and header/composer geometry across all 13 viewports", async ({
    page
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Run 13-viewport sweep once under desktop project");
    test.setTimeout(120_000);

    // Public landing page
    await page.goto("/", { waitUntil: "networkidle" });
    for (const vp of VIEWPORTS_13) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await checkViewportBounds(page, "/", vp.name);
    }

    // Authenticated user
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/register", { waitUntil: "networkidle" });
    await page.fill("#reg-name", "Resp Verifier");
    await page.fill("#reg-email", `resp_${Date.now()}@example.com`);
    await page.fill("#reg-password", "TestPassword@123");
    await page.fill("#reg-confirm", "TestPassword@123");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/profile/, { timeout: 12_000 });

    for (const route of ["/discover", "/genie", "/cart"]) {
      await page.goto(route, { waitUntil: "networkidle" });
      for (const vp of VIEWPORTS_13) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await checkViewportBounds(page, route, vp.name);
      }
    }
  });
});

