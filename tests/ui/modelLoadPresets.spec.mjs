import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.beforeEach(async ({ context }) => {
  test.skip(!process.env.RASPUTIN_TEST_SESSION, "Requires an isolated authenticated test server");
  const session = JSON.parse(await readFile(process.env.RASPUTIN_TEST_SESSION, "utf8"));
  expect((await context.request.post("/api/auth/login", { data: { username: "admin", password: session.password } })).ok()).toBeTruthy();
  await context.request.post("/api/preferences", { data: { onboarded: true } });
});

for (const width of [1440, 768, 390]) {
  test(`load presets, custom values and persistent loading status at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    const model = { key: "preset-native", name: "Preset test model", model: "preset-model.gguf", runtime: "native-llamacpp", provider: "llamacpp", managed: true,
      artifactAvailable: true, hostModelPath: "C:/isolated/preset-model.gguf", sizeMb: 100, runtimeStatus: "stopped", containerStatus: "stopped" };
    let start;
    const fulfill = (route, data) => route.fulfill({ json: { ok: true, data } });
    await page.route("**/api/ui/bootstrap", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      (body.data || body).models = [model];
      await route.fulfill({ response, json: body });
    });
    await page.route("**/api/model-registry", (route) => fulfill(route, { models: [model], providers: [] }));
    await page.route("**/api/warsat/hardware?native_models=true", (route) => fulfill(route, { devices: [{ id: "0", free_mb: 16000 }] }));
    await page.route("**/api/runtime/llamacpp/status", (route) => fulfill(route, { state: "ready", capabilities: {} }));
    await page.route("**/api/model-catalog/load-plan-preview", (route) => fulfill(route, { accepted: true }));
    await page.route("**/api/model-registry/start", (route) => {
      start = route.request().postDataJSON();
      model.runtimeStatus = model.containerStatus = "starting";
      model.loadStatus = { status: "loading" };
      return fulfill(route, { status: "starting" });
    });
    await page.goto("/#chat");
    await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
    await page.getByTestId("chat-model-chip").click();
    await page.getByTestId("model-side-panel").getByRole("button", { name: /preset-model/ }).click();
    const dialog = page.locator(".studio-load-modal");
    const k = dialog.getByRole("group", { name: "K cache quantization presets", exact: true });
    await k.getByRole("button", { name: "8-bit", exact: true }).click();
    await expect(k.getByRole("button", { name: "8-bit", exact: true })).toHaveAttribute("aria-pressed", "true");
    await k.getByRole("button", { name: "Custom", exact: true }).click();
    await dialog.getByLabel("Custom k cache quantization", { exact: true }).fill("q4_0");
    const v = dialog.getByRole("group", { name: "V cache quantization presets", exact: true });
    await v.getByRole("button", { name: "4-bit", exact: true }).click();
    const batch = dialog.getByRole("group", { name: "Evaluation batch size presets", exact: true });
    await batch.getByRole("button", { name: "Custom", exact: true }).click();
    await dialog.getByLabel("Custom evaluation batch size", { exact: true }).fill("384");
    const threads = dialog.getByRole("group", { name: "CPU thread pool presets", exact: true });
    await threads.getByRole("button", { name: "8", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(threads.getByRole("button", { name: "8", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(dialog.getByRole("button", { name: "Load model", exact: true })).toBeEnabled();
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: test.info().outputPath(`presets-${width}.png`), animations: "disabled" });
    await dialog.getByRole("button", { name: "Load model", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    expect(start.profile).toMatchObject({ cacheTypeK: "q4_0", cacheTypeV: "q4_0", batchSize: 384, threads: 8 });
    await expect(page.getByTestId("system-status-trigger")).toContainText("Loading 1");
    await page.goto("/#models");
    const status = page.getByTestId("model-loading-status");
    await expect(status).toBeVisible();
    await expect(status).toContainText("Loading model");
    const trigger = page.getByTestId("system-status-trigger");
    expect(await trigger.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: test.info().outputPath(`loading-${width}.png`), animations: "disabled" });
    model.loadStatus.status = "stopping";
    await expect(status).toContainText("Cancelling load", { timeout: 10000 });
    await expect(page.getByTestId("system-status-trigger")).toContainText("Stopping 1");
    delete model.loadStatus;
    model.runtimeStatus = "reachable";
    model.containerStatus = "running";
    await expect(status).not.toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("system-status-trigger")).not.toContainText("Loading");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });
}
