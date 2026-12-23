import { displayModelName, displayModelSecondary, isModelHealthy, isUserFacingModel, modelTransition } from "../../lib/display.js";

export function chatModelChoices(models, visibleModels, canLoad) {
  const visible = new Set(visibleModels.map(model => model.key));
  const choices = [];
  for (const model of models) {
    const downloaded = canLoad && model.runtime === "native-llamacpp"
      && (model.artifactAvailable ?? model.artifact_available) === true
      && isUserFacingModel(model, false);
    if (!visible.has(model.key) && !downloaded) continue;
    const transition = modelTransition(model);
    const ready = isModelHealthy(model);
    const state = transition || (ready ? "ready" : downloaded ? "downloaded" : "unchecked");
    const name = displayModelName(model, models);
    const secondary = displayModelSecondary(model, models);
    const context = Number(model.contextWindow ?? model.context_window);
    const contextLabel = ready && context > 0 ? `${context.toLocaleString()} ctx` : "";
    const source = model.runtime === "native-llamacpp" ? "Local GGUF"
      : model.runtime === "external-local" ? "Local server"
        : model.runtime === "remote-api" ? "Remote API" : "";
    const detail = [source || secondary, source && model.role, contextLabel].filter(Boolean).join(" · ");
    const search = [name, secondary, detail, model.key, model.model, state].join(" ").toLowerCase();
    choices.push({ model, name, detail, search, state });
  }
  return choices.sort((a, b) => Number(b.state === "ready") - Number(a.state === "ready"));
}

export function filterChatModels(choices, query) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  return choices.filter(choice => terms.every(term => choice.search.includes(term)));
}

export function chatModelShortcut(choices, canManage) {
  const eligible = choices.filter(item => item.state === "ready" || item.state === "downloaded");
  if (!eligible.length) {
    return canManage
      ? { discover: true, label: "Find a model", message: "Load a model to start chatting." }
      : { message: "Ask an administrator to load a chat model." };
  }
  if (eligible.length > 1) return { label: "Choose model", message: "Choose a model to start chatting." };
  const choice = eligible[0];
  return { label: choice.state === "ready" ? "Use model" : "Load model", message: choice.name, choice };
}
