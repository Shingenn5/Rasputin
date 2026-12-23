import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, page, baseURL }) => {
  test.skip(!process.env.RASPUTIN_TEST_PASSWORD, "Requires an isolated Native Host");
  expect(new URL(baseURL).hostname).toBe("127.0.0.1");
  const login = await context.request.post("/api/auth/login", {
    data: { username: "admin", password: process.env.RASPUTIN_TEST_PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  await page.route("**/api/ui/bootstrap", async (route) => {
    const json = await (await route.fetch()).json();
    Object.assign(json.data.preferences, { onboarded: true, sidebarCollapsed: false, testingMode: false });
    json.data.models = [];
    await route.fulfill({ json });
  });
  await page.route("**/api/model-registry", (route) => route.fulfill({ json: { ok: true, data: { models: [] } } }));
});

test("preferences save only edited fields, retain a failed edit and survive reload", async ({ page }) => {
  const writes = [];
  await page.route("**/api/settings/general", async (route) => {
    writes.push(route.request().postDataJSON().key);
    if (writes.length === 1) return route.fulfill({ status: 503, json: { ok: false, error: "Save unavailable" } });
    return route.continue();
  });
  await page.goto("/#settings/general");
  const markdown = page.locator("#markdown-switch");
  await expect(markdown).toBeEnabled();
  const initial = await markdown.isChecked();
  const save = page.getByRole("button", { name: "Save Changes", exact: true });
  await expect(save).toBeDisabled();
  await markdown.click();
  await save.click();
  await expect(save).toBeEnabled();
  await expect(markdown).toBeChecked({ checked: !initial });
  await save.click();
  await expect(page.getByText("Changes saved", { exact: true })).toBeVisible();
  expect(writes).toEqual(["markdownOutput", "markdownOutput"]);
  await page.reload();
  await expect(markdown).toBeEnabled();
  await expect(markdown).toBeChecked({ checked: !initial });
});

test("compact dashboard exposes status and both work modes", async ({ page }) => {
  await page.goto("/#home");
  const status = page.locator(".dashboard-details");
  await expect(status.getByText("Active runs")).toBeHidden();
  await status.locator("summary").press("Enter");
  await expect(status.getByText("Active runs")).toBeVisible();
  await page.getByTestId("dashboard-open-assistant").click();
  await expect(page).toHaveURL(/#assistant$/);
  await page.goBack();
  await page.getByTestId("dashboard-open-workstation").click();
  await expect(page.locator("#objective")).toBeVisible();
  await page.locator(".chat-workspace").click();
  await expect(page.locator("#workspacesView")).toBeVisible();
});

test("dashboard search opens the connection editor even when history search fails", async ({ page }) => {
  await page.route("**/api/search?**", (route) => route.fulfill({ status: 503, json: { ok: false } }));
  await page.goto("/#home");
  const search = page.getByRole("button", { name: "Search Rasputin commands and history" });
  await search.click();
  const input = page.getByRole("dialog", { name: "Command palette" }).getByRole("combobox");
  await expect(input).toBeFocused();
  await input.fill("connect");
  await expect(page.getByText(/History search failed/)).toBeVisible();
  await input.press("Enter");
  await expect(page.locator("#model-library-sources input[type=url]")).toBeFocused();
  await expect(page.locator("#models-tab-installed")).toHaveAttribute("aria-selected", "true");
});

for (const [width, height] of [[1366, 768], [768, 900], [390, 844], [320, 640]]) {
  test(`model setup and navigation are reachable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/#chat");
    const setup = page.getByTestId("chat-launch-readiness");
    await expect(setup).toBeVisible();
    await expect(page.locator(".cc-quick-action-center")).not.toContainText("READY");
    await expect(page.locator("#objective")).toBeInViewport();
    await page.getByTestId("featured-prompt-recipe").last().click();
    await page.getByTestId("prompt-recipe-close").click();
    if (width >= 640) {
      await expect(page.getByTestId("nav-settings")).toBeInViewport({ ratio: 1 });
    } else {
      await page.locator(".ras-mobile-bar").getByRole("button", { name: "Search Rasputin" }).click();
      await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
      await page.keyboard.press("Escape");
    }
    const options = setup.locator("summary");
    await expect(setup.getByText("Connect endpoint")).toBeHidden();
    await options.press("Enter");
    await expect(setup.getByText("Connect endpoint")).toBeVisible();
    await options.press("Escape");
    await expect(options).toBeFocused();
    await expect(setup.getByText("Connect endpoint")).toBeHidden();
    await options.click();
    await setup.getByRole("button", { name: "Connect endpoint" }).click();
    const endpoint = page.locator("#model-library-sources input[type=url]");
    await expect(endpoint).toBeFocused();
    await expect(endpoint).toBeInViewport();
    await page.getByRole("button", { name: "Add existing model" }).click();
    await page.locator('[aria-controls="library-filters"]').click();
    const filter = page.getByLabel("Filter models by availability");
    await filter.selectOption("ready");
    await expect(filter).toHaveValue("ready");
    await filter.selectOption("all");
    if (width < 800) {
      const search = page.locator(".models-inventory-search");
      const { height } = await search.boundingBox();
      expect(height).toBeGreaterThanOrEqual(44);
      expect(height).toBeLessThanOrEqual(56);
    }
    const tabs = page.locator("#models-navigation [role=tab]");
    await expect(tabs).toHaveCount(5);
    for (const tab of await tabs.all()) {
      await expect(tab).toBeInViewport({ ratio: 1 });
      expect(await tab.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    }
    await page.locator("#models-tab-installed").press("ArrowRight");
    await expect(page.locator("#models-tab-running")).toBeFocused();
    await expect(page.locator("#models-tab-running")).toHaveAttribute("aria-selected", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });
}
