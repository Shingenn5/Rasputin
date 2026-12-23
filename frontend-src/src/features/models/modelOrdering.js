import { catalogVramEstimateGb } from "./modelPlacement.js";
import { modelOperationalSignal } from "./modelPresentation.js";

const names = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function compareKnown(a, b, direction) {
  const knownA = Number.isFinite(a) && a > 0;
  const knownB = Number.isFinite(b) && b > 0;
  if (!knownA || !knownB) return Number(knownB) - Number(knownA);
  return direction * (a - b);
}

function statusRank(model) {
  const signal = modelOperationalSignal(model);
  if (signal.key === "live") return 0;
  if (signal.action === "load") return 1;
  return signal.key === "down" ? 3 : 2;
}

export function orderLibrary(models, sort, label) {
  return [...models].sort((a, b) => {
    let difference = 0;
    if (sort === "ready") difference = statusRank(a) - statusRank(b);
    if (sort === "small" || sort === "large") {
      const size = model => Number(model.sizeBytes ?? model.size_bytes ?? model.sizeMb * 1048576);
      difference = compareKnown(size(a), size(b), sort === "small" ? 1 : -1);
    }
    return difference || names.compare(label(a), label(b)) || names.compare(a.key, b.key);
  });
}

function matchRank(item, query) {
  const id = (item.modelId || item.id || "").toLowerCase();
  const name = id.split("/").pop();
  if (id === query) return 0;
  if (name === query || item.name?.toLowerCase() === query) return 1;
  if (name.startsWith(query)) return 2;
  return 3;
}

// Order the full filtered result set before taking a page. Fit enrichment on
// older desktop backends can change the order returned by Hugging Face.
export function orderCatalog(items, sort, search) {
  const query = search.trim().toLowerCase();
  return [...items].sort((a, b) => {
    let difference = 0;
    if (sort === "popular" && query) difference = matchRank(a, query) - matchRank(b, query);
    if (sort === "lastModified") difference = compareKnown(Date.parse(a.lastModified), Date.parse(b.lastModified), -1);
    if (sort === "vram_asc" || sort === "vram_desc") {
      difference = compareKnown(catalogVramEstimateGb(a), catalogVramEstimateGb(b), sort === "vram_asc" ? 1 : -1);
    }
    if (sort === "likes") difference = (b.likes || 0) - (a.likes || 0);
    if (sort === "downloads" || sort === "popular") difference ||= (b.downloads || 0) - (a.downloads || 0);
    return difference || names.compare(a.name, b.name) || names.compare(a.modelId || a.id, b.modelId || b.id);
  });
}
