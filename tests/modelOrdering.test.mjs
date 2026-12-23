import test from "node:test";
import assert from "node:assert/strict";
import { orderCatalog, orderLibrary } from "../frontend-src/src/features/models/modelOrdering.js";

const items = [
  { id: "org/A10", name: "A10", downloads: 99, likes: 1, vramEstimateGb: 9, lastModified: "2026-01-01" },
  { id: "org/A2", name: "A2", downloads: 9, likes: 100, vramEstimateGb: 3, lastModified: "2026-03-02" },
  { id: "org/A", name: "A", downloads: 1, likes: 2 },
];
const names = items => items.map(item => item.name);

test("match priority applies to best match and explicit sorts use the selected metric", () => {
  const sorted = sort => names(orderCatalog(items, sort, "a"));
  assert.deepEqual(sorted("popular"), ["A", "A10", "A2"]);
  assert.deepEqual(sorted("downloads"), ["A10", "A2", "A"]);
  assert.deepEqual(sorted("likes"), ["A2", "A", "A10"]);
  assert.deepEqual(sorted("lastModified"), ["A2", "A10", "A"]);
  assert.deepEqual(sorted("vram_desc"), ["A10", "A2", "A"]);
  assert.deepEqual(sorted("vram_asc"), ["A2", "A10", "A"]);
});

test("library numbers sort naturally and missing sizes stay last in either direction", () => {
  const library = items.map(item => ({ ...item, sizeBytes: item.vramEstimateGb }));
  const sorted = sort => names(orderLibrary(library, sort, model => model.name));
  assert.deepEqual(sorted("name"), ["A", "A2", "A10"]);
  assert.deepEqual(sorted("large"), ["A10", "A2", "A"]);
  assert.deepEqual(sorted("small"), ["A2", "A10", "A"]);
  assert.deepEqual(names(library), ["A10", "A2", "A"]);
});
