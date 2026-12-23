import { expect, test } from "@playwright/test";

const ready = { key: "ready", model: "Atlas Chat", role: "main", provider: "openai-compatible", runtime: "external-local", enabled: true, runtimeStatus: "reachable", contextWindow: 16384 };
const local = { key: "local", model: "Cedar-7B-Q4_K_M.gguf", role: "coder", provider: "llamacpp", runtime: "native-llamacpp",
  artifactAvailable: true, managed: true, enabled: true, sizeMb: 4000, sizeBytes: 4194304000,
  containerStatus: "stopped", runtimeStatus: "stopped", contextWindow: 8192 };

async function openChat({ page, context, baseURL }, models) {
  test.skip(!process.env.RASPUTIN_TEST_PASSWORD, "Requires an isolated Native Host");
  expect(new URL(baseURL).hostname).toBe("127.0.0.1");
  const login = await context.request.post("/api/auth/login", { data: { username: "admin", password: process.env.RASPUTIN_TEST_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const reply = (route, data) => route.fulfill({ json: { ok: true, data } });
  await page.route("**/api/ui/bootstrap", async route => {
    const json = await (await route.fetch()).json();
    Object.assign(json.data.preferences, { onboarded: true, testingMode: false });
    json.data.models = models;
    await route.fulfill({ json });
  });
  await page.route("**/api/model-registry", route => reply(route, { models, providers: [] }));
  await page.route("**/api/model-catalog/load-plan-preview", route => reply(route, { accepted: true, blocked: false }));
  await page.route("**/api/runtime/llamacpp/status", route => reply(route, { state: "ready", capabilities: {} }));
  await page.route("**/api/warsat/hardware?native_models=true", route => reply(route, { devices: [{ id: "0", free_mb: 16000 }] }));
  const requests = [];
  await page.route("**/api/model-registry/start", route => {
    requests.push(route.request().postDataJSON());
    Object.assign(models.find(model => model.key === "local"), { runtimeStatus: "starting", loadStatus: { status: "loading" } });
    return reply(route, { ok: true, status: "starting" });
  });
  await page.goto("/#chat");
  await page.locator("#objective").fill("Keep this draft while changing models");
  return requests;
}

test("empty chat goes straight to discovery and Back restores the draft", async ({ page, context, baseURL }) => {
  await openChat({ page, context, baseURL }, []);
  await page.route("**/api/model-catalog**", route => route.fulfill({ json: { ok: true, data: { items: [] } } }));
  await page.getByTestId("chat-launch-readiness").getByRole("button", { name: "Find a model" }).click();
  await expect(page.locator("#models-tab-library")).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(page.locator("#objective")).toHaveValue("Keep this draft while changing models");
});

test("a single ready model is one click away and never starts a server", async ({ page, context, baseURL }) => {
  const requests = await openChat({ page, context, baseURL }, [ready]);
  await page.getByRole("button", { name: "Use model", exact: true }).click();
  await expect(page.locator("#objective")).toBeFocused();
  await expect(page.locator("#sendBtn")).toBeEnabled();
  expect(requests).toEqual([]);
});

test("a single download opens the load review directly, with no implicit start", async ({ page, context, baseURL }) => {
  const requests = await openChat({ page, context, baseURL }, [{ ...local }]);
  await page.getByTestId("chat-launch-readiness").getByRole("button", { name: "Load model" }).click();
  await expect(page.locator(".studio-load-modal")).toBeVisible();
  expect(requests).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.locator("#objective")).toHaveValue("Keep this draft while changing models");
});

for (const [width, outcome] of [[1440, "ready"], [390, "failed"]]) {
  test(`load stays on the requested model through ${outcome} at ${width}px`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 880 });
    const download = { ...local };
    const requests = await openChat({ page, context, baseURL }, [
      download, ready, { ...local, key: "missing", artifactAvailable: false },
    ]);
    const identity = page.getByTestId("chat-selected-model-key");
    await page.getByRole("button", { name: "Choose model", exact: true }).click();
    const picker = page.getByTestId("model-side-panel");
    const rows = picker.getByTestId("model-option");
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText("Atlas Chat");
    const filter = picker.getByRole("searchbox");
    await filter.press("ArrowDown");
    await expect(rows.first()).toBeFocused();
    await rows.first().press("ArrowUp");
    await expect(filter).toBeFocused();
    await expect(page.getByRole("dialog", { name: "Select a model to load" })).toHaveCSS("opacity", "1");
    await page.screenshot({ path: test.info().outputPath(`choices-${width}.png`), animations: "disabled" });
    await filter.fill("coder cedar");
    await filter.press("Enter");
    const confirm = page.locator(".studio-load-modal").getByRole("button", { name: "Load model", exact: true });
    await expect(confirm).toBeEnabled();
    expect(requests).toHaveLength(0);
    await confirm.click();
    await expect(page.getByTestId("chat-model-transition")).toContainText("Cedar");
    await expect(identity).toHaveAttribute("data-model-key", "local");
    await expect(page.locator("#sendBtn")).toBeDisabled();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ key: "local", background: true });
    delete download.loadStatus;
    if (outcome === "ready") Object.assign(download, { runtimeStatus: "reachable", containerStatus: "running" });
    else Object.assign(download, { runtimeStatus: "stopped", lastLoadFailure: { message: "Test load failed" } });
    await expect(page.getByTestId("chat-model-transition")).toHaveCount(0);
    await expect(identity).toHaveAttribute("data-model-key", "local");
    await expect(page.locator("#objective")).toHaveValue("Keep this draft while changing models");
    if (outcome === "ready") await expect(page.locator("#sendBtn")).toBeEnabled();
    else {
      await expect(page.locator("#sendBtn")).toBeDisabled();
      await expect(page.getByTestId("chat-launch-readiness")).toContainText("failed to load");
      await page.getByTestId("chat-model-chip").click();
      await filter.fill("atlas");
      await filter.press("Enter");
      await expect(identity).toHaveAttribute("data-model-key", "ready");
      await expect(page.locator("#sendBtn")).toBeEnabled();
    }
  });
}
