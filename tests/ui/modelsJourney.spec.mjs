import { expect, test } from "@playwright/test";

for (const width of [1440, 820, 390]) {
  test(`library to Model Hub to load at ${width}px`, async ({ page, context, baseURL }) => {
    test.skip(!process.env.RASPUTIN_TEST_PASSWORD, "Requires an isolated Native Host");
    expect(new URL(baseURL).hostname).toBe("127.0.0.1");
    await page.setViewportSize({ width, height: 880 });
    const login = await context.request.post("/api/auth/login", { data: { username: "admin", password: process.env.RASPUTIN_TEST_PASSWORD } });
    expect(login.ok()).toBeTruthy();
    const reply = (route, data) => route.fulfill({ json: { ok: true, data } });
    const modelId = "forest/Cedar-GGUF";
    const variant = { id: "Cedar-Q4_K_M.gguf", quantization: "Q4_K_M", compatibilityState: "compatible", totalBytes: 4194304000 };
    const local = { key: "cedar", name: "Cedar", model: variant.id, role: "main", runtime: "native-llamacpp", provider: "llamacpp",
      artifactId: "cedar-file", hostModelPath: variant.id, artifactAvailable: true, managed: true, enabled: true,
      runtimeStatus: "stopped", containerStatus: "stopped", sizeBytes: variant.totalBytes, contextWindow: 8192 };
    const models = [10, 2].map(n => ({ ...local, key: "birch" + n, name: "Birch " + n, artifactId: "birch" + n, hostModelPath: "birch" + n + ".gguf", model: "birch" + n, sizeBytes: n * 1073741824 }));
    const queries = [], downloads = [], starts = [];
    const items = ["Oak", "Cedar-GGUF", "Pine"].map((name, i) => ({
      name, id: "forest/" + name, modelId: "forest/" + name, downloads: [500, 3, 85][i], vramEstimateGb: [10, 6, 3][i], source: "huggingface",
    }));
    await page.route("**/api/ui/bootstrap", async route => {
      const json = await (await route.fetch()).json();
      Object.assign(json.data.preferences, { onboarded: true, testingMode: false });
      json.data.security = { ...json.data.security, native: true, desktopOnly: true };
      json.data.models = models;
      await route.fulfill({ json });
    });
    await page.route("**/api/model-registry", route => reply(route, { models, providers: [] }));
    await page.route("**/api/model-catalog/load-plan-preview", route => reply(route, { accepted: true, blocked: false }));
    await page.route("**/api/runtime/llamacpp/status", route => reply(route, { state: "ready", capabilities: {} }));
    await page.route("**/api/warsat/hardware?native_models=true", route => reply(route, { devices: [{ id: "0", free_mb: 16000 }] }));
    await page.route("**/api/model-catalog/search?**", route => {
      queries.push(new URL(route.request().url()).searchParams.get("q"));
      return reply(route, { items });
    });
    await page.route("**/api/model-catalog/model/**", route => reply(route, { variants: [variant] }));
    await page.route("**/api/models/download", route => {
      downloads.push(route.request().postDataJSON());
      return reply(route, { id: "job" });
    });
    let done = false;
    await page.route("**/api/models/downloads", route => {
      if (done && !models.includes(local)) models.push(local);
      return reply(route, { jobs: downloads.length ? [{ id: "job", modelId, state: done ? "completed" : "downloading", artifact: { artifactId: local.artifactId } }] : [] });
    });
    await page.route("**/api/model-registry/start", route => {
      starts.push(route.request().postDataJSON());
      Object.assign(local, { runtimeStatus: "starting", loadStatus: { status: "loading" } });
      return reply(route, { ok: true, status: "starting" });
    });
    const capture = async name => {
      await page.screenshot({ path: test.info().outputPath(name + width + ".png"), animations: "disabled" });
      expect(await page.locator("#modelsView").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    };
    await page.goto("/#models");
    const first = page.getByTestId("installed-model-row").first();
    await expect(first).toContainText("Birch 2");
    await capture("library");
    await page.getByLabel("Sort your models").selectOption("large");
    await expect(first).toContainText("Birch 10");
    await first.locator(".model-card-select").click();
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(first.locator(".model-card-select")).toBeFocused();
    const search = page.getByLabel("Filter installed models");
    await search.fill("Cedar-GGUF");
    expect(queries).toEqual([]);
    await search.press("Enter");
    const rows = page.getByTestId("discover-model-row");
    await expect(rows.first()).toContainText("Cedar-GGUF");
    expect(queries).toEqual(["Cedar-GGUF"]);
    await capture("hub");
    await page.getByLabel("Sort Model Hub").selectOption("vram_asc");
    await expect(rows.first()).toContainText("Pine");
    await rows.filter({ hasText: "Cedar" }).getByTestId("discover-row-download").press("Enter");
    await expect(page.getByTestId("model-download-progress-rail")).toBeVisible();
    expect(downloads).toEqual([{ modelId, variant }]);
    done = true;
    await page.locator(".model-ready-bar").getByRole("button", { name: "Load model" }).click();
    const dialog = page.locator(".studio-load-modal");
    await expect(dialog).toContainText("Cedar");
    expect(starts).toEqual([]);
    await expect(dialog.getByText("GPU offload layers", { exact: true })).toBeHidden();
    await capture("load");
    await dialog.getByRole("button", { name: "Load model", exact: true }).click();
    await expect(dialog).toBeHidden();
    expect(starts).toHaveLength(1);
    expect(starts[0].key).toBe(local.key);
    await expect(page.getByTestId("system-status-trigger")).toHaveAttribute("data-loading", "true");
    await expect(rows.filter({ hasText: "Cedar" }).getByTestId("discover-row-download")).toBeDisabled();
    await expect(page.locator(".model-ready-bar")).toHaveCount(0);
    const trigger = page.getByTestId("system-status-trigger");
    const dock = width >= 640 ? "#rasputin-sidebar" : ".ras-mobile-bar";
    await expect(page.locator(dock).getByTestId("system-status-trigger")).toBeInViewport();
    await capture("loading");
    await trigger.click();
    await expect(page.getByRole("dialog", { name: "System status" })).toBeInViewport({ ratio: 1 });
    await capture("status");
    await page.keyboard.press("Escape");
    Object.assign(local, { runtimeStatus: "reachable", containerStatus: "running", loadStatus: null });
    const chat = page.locator(".model-ready-bar").getByRole("button", { name: "Use in chat" });
    await expect(chat).toBeVisible({ timeout: 12000 });
    await chat.click();
    await expect(page.locator("#objective")).toBeVisible();
    expect(starts).toHaveLength(1);
  });
}
