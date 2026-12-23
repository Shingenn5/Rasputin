import assert from "node:assert/strict";
import test from "node:test";
import { chatModelChoices, chatModelShortcut, filterChatModels } from "../frontend-src/src/features/chat/chatModelChoices.js";
import { isModelHealthy, modelHealthLine, modelTransition } from "../frontend-src/src/lib/display.js";

const native = { key: "gguf", model: "Cedar-7B.gguf", runtime: "native-llamacpp", role: "coder", artifact_available: true };
const ready = { key: "external", model: "Atlas", runtime: "external-local", provider: "openai-compatible", runtimeStatus: "reachable" };

test("switcher prioritizes ready models and matches multiple terms across fields", () => {
  const choices = chatModelChoices([native, ready], [ready], true);
  assert.deepEqual(choices.map(item => item.state), ["ready", "downloaded"]);
  assert.deepEqual(filterChatModels(choices, "CODER  cedar local"), [choices[1]]);
  assert.deepEqual(filterChatModels(choices, "server atlas"), [choices[0]]);
  assert.deepEqual(filterChatModels(choices, "cedar external"), []);
});

test("missing weights, disabled models and embeddings are excluded from load shortcuts", () => {
  const models = [native, { ...native, key: "disabled", enabled: false },
    { ...native, key: "missing", artifact_available: false }, { ...native, key: "embedding", role: "embeddings" }];
  assert.deepEqual(chatModelChoices(models, [], true).map(item => item.model.key), ["gguf"]);
  assert.deepEqual(chatModelChoices(models, [], false), []);
});

test("a transition overrides stale health, including cancellation", () => {
  const loading = { ...native, runtime_status: "reachable", load_status: { status: "loading" } };
  assert.equal(isModelHealthy(loading), false);
  assert.equal(modelTransition(loading), "loading");
  assert.match(modelHealthLine(loading), /^Loading Cedar/);
  const stopping = { ...native, runtimeStatus: "starting", loadStatus: { status: "stopping" } };
  assert.equal(modelTransition(stopping), "stopping");
  assert.equal(chatModelChoices([stopping], [], true)[0].state, "stopping");
  assert.equal(isModelHealthy({ ...native, runtimeStatus: "reachable" }), true);
});

test("unknown remote endpoints are never advertised as ready", () => {
  const remote = { ...ready, runtime: "remote-api", runtimeStatus: "unknown" };
  assert.equal(chatModelChoices([remote], [remote], true)[0].state, "unchecked");
});

test("model discovery and downloads stay restricted to administrators", () => {
  assert.equal(chatModelShortcut([], false).label, undefined);
  assert.equal(chatModelShortcut([], true).discover, true);
  const memberChoices = chatModelChoices([ready, native], [ready], false);
  assert.equal(chatModelShortcut(memberChoices, false).choice.model.key, "external");
});
