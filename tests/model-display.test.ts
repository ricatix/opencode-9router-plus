import { expect, test } from "bun:test";
import { acceptDiscoveryEntries } from "../src/index.js";
import { resolveModel } from "../src/model-mapper.js";
import { createModelsDevClient } from "../src/models-dev.js";

const client = (models: object, api: object = {}) =>
  createModelsDevClient({
    apiUrl: "https://unused.invalid/api",
    modelsUrl: "https://unused.invalid/models",
    cache: {
      read: async (name) => (name === "models-dev-api" ? api : models),
      write: async () => {},
    },
    fetch: async () => {
      throw new TypeError("Expected in-memory catalogs");
    },
  });

test.each([
  ["cx/gpt-6.2-sol", "GPT-6.2 Sol (OpenAI Codex)"],
  ["cx/gpt-6.2-sol[1m]", "GPT-6.2 Sol [1m] (OpenAI Codex)"],
  ["cmc/gpt-6.2-sol", "GPT-6.2 Sol (Command Code)"],
  ["custom-alias/gpt-6.2-sol", "GPT-6.2 Sol (custom-alias)"],
  ["gpt-6.2-sol", "GPT-6.2 Sol"],
])("labels %s by route owner without changing its ID", async (id, name) => {
  const entry = await resolveModel(
    id,
    client({ "openai/gpt-6.2-sol": { name: "GPT-6.2 Sol" } }),
  );
  expect(entry).toMatchObject({ id, name });
});

test("marks only slashless IDs with explicit combo ownership after discovery normalization", async () => {
  const records = acceptDiscoveryEntries([
    { id: "daily", name: "Daily", owned_by: "combo" },
    { id: "combo/demo-model", name: "Demo", owned_by: "combo" },
    { id: "ordinary", name: "Ordinary" },
    Object.assign(Object.create({ owned_by: "combo" }), { id: "inherited" }),
  ]);
  const entries = await Promise.all(
    records.map((record) => resolveModel(record, client({}))),
  );
  expect(entries.map((entry) => entry.name)).toEqual([
    "Daily (Combo)",
    "Demo (combo)",
    "Ordinary",
    "inherited",
  ]);
});

test.each([
  ["fallback[1m]", "Base", undefined],
  ["exact[1m]", "Exact", undefined],
  ["ambiguous-exact[1m]", undefined, undefined],
  ["ambiguous-base[1m]", undefined, undefined],
  ["fallback[1m][1m]", undefined, undefined],
  ["fallback[1M]", undefined, undefined],
  ["fallback[1m]-other", undefined, undefined],
  ["live[1m]", "Live", { context: 1_000_000, output: 20 }],
])(
  "resolves metadata and atomic live-only extended limits for %s",
  async (leaf, family, limit) => {
    const metadata = {
      "openai/fallback": { family: "Base", limit: { context: 10, output: 1 } },
      "openai/exact": { family: "Base" },
      "openai/exact[1m]": {
        family: "Exact",
        limit: { context: 10, output: 1 },
      },
      "openai/ambiguous-exact": { family: "Base" },
      "openai/ambiguous-exact[1m]": { family: "A" },
      "other/ambiguous-exact[1m]": { family: "B" },
      "openai/ambiguous-base": { family: "A" },
      "other/ambiguous-base": { family: "B" },
      "openai/live": { family: "Live" },
    };
    const entry = await resolveModel(
      {
        id: `private/${leaf}`,
        live: {
          capabilities: { contextWindow: 500 },
          max_completion_tokens: 20,
          context_length: leaf === "live[1m]" ? 1_000_000 : undefined,
        },
      },
      client(metadata),
    );
    expect({ family: entry.family, limit: entry.limit }).toEqual({
      family,
      limit,
    });
  },
);

test("reviewed extended routes keep canonical metadata without importing its limits", async () => {
  const entry = await resolveModel(
    { id: "cx/gpt-5.6-sol[1m]", live: { name: "Live [1m] (OpenAI Codex)" } },
    client(
      { "other/gpt-5.6-sol[1m]": { family: "Noncanonical" } },
      {
        openai: {
          models: {
            "gpt-5.6-sol": {
              family: "Canonical",
              limit: { context: 10, output: 1 },
            },
          },
        },
      },
    ),
  );
  expect(entry).toMatchObject({
    name: "Live [1m] (OpenAI Codex)",
    family: "Canonical",
  });
  expect(entry.limit).toBeUndefined();
});
