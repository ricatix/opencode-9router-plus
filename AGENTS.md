# PROJECT KNOWLEDGE BASE

**Maintained manually:** current behavior
**Commit:** 5cdb423
**Branch:** main

## OVERVIEW

TypeScript ESM plugin for OpenCode. Runtime accepts explicit valid live 9router IDs, regardless of optional `kind`, preserves bounded normalized live metadata, and injects provider/model config without hardcoded lists in `opencode.json`. Non-LLM routes may appear. Reviewed static catalog supplies canonical lookup, fallback reasoning, and variants. `models.dev` enriches nonboolean metadata only. Unmatched models use conservative fallback.

## STRUCTURE

```text
opencode-9router-plus/
├── src/
│   ├── index.ts                         # runtime discovery and provider injection
│   ├── cli.ts                           # install/check/uninstall CLI
│   ├── model-mapper.ts                  # catalog, enrichment, safe fallback
│   ├── llm-catalog.ts                   # catalog validation and route matching
│   ├── capability-resolver.ts           # reasoning variant resolver
│   ├── generated/9router-llm-catalog.ts # generated reviewed catalog
│   ├── models-dev.ts                    # models.dev metadata enrichment
│   └── cache.ts                         # 24h models.dev cache
├── scripts/extract-9router-llm-catalog.ts # audited catalog extractor
├── scripts/render-9router-upstream-report.sh # upstream-watch report renderer
├── tests/                               # Bun tests
├── assets/images/                       # README images
├── dist/                                # generated; ignored
├── package.json                         # ESM package and scripts
└── tsconfig.json                        # strict NodeNext TypeScript
```

## WHERE TO LOOK

| Task                                   | Location                                 | Notes                                                                                                                               |
| -------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Runtime provider injection and listing | `src/index.ts`                           | Uses live `${baseUrl}/models`, preserves bounded normalized metadata; default base URL ends in `/v1`, with compatibility fallbacks. |
| Model entry mapping                    | `src/model-mapper.ts`                    | Applies canonical catalog lookup, fallback reasoning/variants, optional metadata enrichment, safe fallback.                         |
| Catalog route matching                 | `src/llm-catalog.ts`                     | Broadly validates catalog structure and matches runtime route IDs.                                                                  |
| Reasoning variants                     | `src/capability-resolver.ts`             | Resolves route-aware variants: validated live wins, provider-aware catalog fallback.                                                |
| Generated catalog                      | `src/generated/9router-llm-catalog.ts`   | Reviewed static catalog output.                                                                                                     |
| Catalog extraction                     | `scripts/extract-9router-llm-catalog.ts` | Extracts only audited upstream inputs.                                                                                              |
| Upstream watch                         | renderer and workflow                    | Watch renders reports; audited refresh is separate.                                                                                 |
| Metadata enrichment                    | `src/models-dev.ts`, `src/cache.ts`      | `models.dev` metadata only; cache TTL 24h.                                                                                          |
| Config CLI                             | `src/cli.ts`                             | Safe install, check, uninstall, JSONC refusal.                                                                                      |
| Tests                                  | `tests/`                                 | Run with `bun test`.                                                                                                                |
| Public docs                            | `README.md`                              | Install, env, catalog, diagnostics, uninstall.                                                                                      |

## CODE MAP

| Symbol                                   | Location                     | Role                                                       |
| ---------------------------------------- | ---------------------------- | ---------------------------------------------------------- |
| `plugin`                                 | `src/index.ts`               | OpenCode plugin factory and live model listing.            |
| `resolveModel`                           | `src/model-mapper.ts`        | Builds entries from catalog, enrichment, or safe template. |
| `matchLlmCatalogRoute`                   | `src/llm-catalog.ts`         | Matches runtime ID to reviewed route.                      |
| `resolveReasoningVariants`               | `src/capability-resolver.ts` | Resolves route-owner reasoning policy and router inputs.    |
| `lookupModelsDev`                        | `src/models-dev.ts`          | Builds metadata index.                                     |
| `readCache`, `writeCache`, `getCacheAge` | `src/cache.ts`               | Manages models.dev cache and diagnostics.                  |

## CONVENTIONS

- ESM package: local TypeScript imports use `.js` suffix.
- TypeScript: ES2022, NodeNext, declarations, strict mode, unused local and parameter checks.
- Runtime env: `OPENCODE_9ROUTER_URL`, `OPENCODE_9ROUTER_API_KEY`, `OPENCODE_9ROUTER_TIMEOUT_MS`.
- Keep the OpenAI-compatible provider `options.name` as lowercase `9router`; OpenCode uses the provider ID as the case-sensitive `providerOptions` namespace for reasoning variants.
- Mapper passes final reasoning and live capabilities to the route resolver. Plugin-owned config variants include disabled tombstones for inactive known picker keys, including nonreasoning and mapper failures; user-owned model entries are skipped unchanged. Tombstones are config-only, not active resolver payloads.
- Resolver precedence: validated live `thinking_levels` (top-level `/v1/models` selectable levels), per-model thinking levels, first matching provider-scoped pattern rule, then known format levels. A malformed live `thinking_levels` is ignored whole, not partially, so static fallback still applies; live levels never bypass `thinkingCanDisable: false`, omit `none`, or re-admit `none` on omission-only transports. A valid live `thinkingFormat` overrides the static format; a valid live `thinkingCanDisable` always wins. Effort levels send `reasoningEffort`; toggle labels (where a route offers them) send `thinking` enabled/disabled; these target the 9router router API, not upstream-native payload shapes. `none` is offered only where the contract proves explicit disable (zai/minimax toggles); omission-only transports and formats (CMC commandcode, tokenrouter, step, nous, gemini-level, muse alias) exclude `none` and live `thinkingCanDisable: false` always removes it. New models may use known live formats, but exact exceptions unpublished in the catalog are not guaranteed.
- Offline runtime proof is opt-in via `bun run build && bun tests/reasoning-runtime.smoke.ts`: loopback mock, temporary HOME/XDG/config/cache, preseeded empty models.dev caches, macOS `sandbox-exec` denying non-loopback outbound, `opencode` on `PATH`. Captured wire proves router-input forwarding on the tested binary (OpenCode 1.19.0, bundled `@ai-sdk/openai-compatible` 2.0.41) only; upstream enforcement is not proven and HTTP 200 or logger `THINK` lines are not authority over upstream behavior. Do not extend these results to the full peer range or other platforms.
- Package entry uses the supported `PluginModule` default `{ id, server }` so helper exports are not loaded as plugin factories. The `chat.message` hook rejects explicit unsupported variants only for plugin-owned models before generation; unset selections and manual models are unchanged.
- Live discovery trusts only explicit valid `id`; `kind` is optional and ignored. It preserves bounded normalized name, capabilities, limits, and top-level `thinking_levels` (at most 16 unique bounded strings). Live values take priority for those fields; reviewed static catalog supplies canonical lookup, fallback reasoning, and variants. The resolver re-validates `thinking_levels` against the known level names and ignores the whole array on any unknown or duplicate entry.
- `models.dev` uses reviewed canonical/provider references or, for uncataloged routes, a unique case-sensitive global leaf. After an exact leaf miss (not ambiguity), a terminal `[1m]` can be removed for metadata lookup only. Extended routes take limits only from a complete live pair. Metadata has no boolean capability authority.
- Picker labels use the reviewed route owner, the original alias when unknown, or `Combo` when advertised by the live listing. `[1m]` stays visible and remains part of the request ID. Manual entries are not relabeled.
- CLI config writes back up existing files and write atomically. Commented `.jsonc` fallback edits are refused.
- Prefer `bun run check` for Biome format check and lint over TypeScript in `src/`, `scripts/`, and `tests/`, unused-code, typecheck, and deterministic tests. `bun run format` writes Biome formatting for that same TypeScript scope. `bun run build` creates `dist/`. Use `bun run test:live` only with `OPENCODE_9ROUTER_API_KEY`. Release runs `bun run check` before `npm publish`; `prepublishOnly` retains `npm run clean && npm run build`.

## ANTI-PATTERNS

- Do not hardcode 9router model lists in `opencode.json`.
- Do not treat `models.dev` as capability authority.
- Do not refresh catalog from unreviewed upstream changes. Watch reports first; audited refresh PR later.
- Extractor policy containers reject spread/accessor/computed/shorthand members during named-field lookup. Operational property values remain unvisited; static picker/capability object spreads retain source-order precedence, while duplicate literal keys are rejected.
- Do not add fields violating `https://opencode.ai/config.json`.
- Do not write API keys to docs, config examples, logs, or this file.
- Do not treat `dist/` as source.
- Do not commit or push `docs/superpowers/`; local-only and ignored. Tracked legacy docs need separate `git rm --cached` later.

## NOTES

- The local upstream 9router checkout is `.slim/clonedeps/repos/decolua__9router/`, with its own Git history and `origin` at `https://github.com/decolua/9router.git`. Run upstream fetch/merge commands in that checkout, not the plugin root; never merge the router application's unrelated history into this plugin. Check its branch and local diff before updating, and preserve existing edits. Fetching upstream does not refresh the plugin catalog.
- Catalog route matching runs before models.dev enrichment. Live name, capabilities, and limits take precedence; provider `models.dev` metadata is preferred field-by-field, with global metadata filling missing nonboolean fields. Exact lookup rejects ambiguity. Models without unambiguous metadata retain conservative fallback.
- Catalog extractor, upstream watch renderer, runtime, and mapping are covered by Bun tests.
- Upstream watch workflow reports changes only. It does not refresh catalog, publish, tag, or release.
- `models.dev` cache: `~/.cache/opencode-9router-plus/models-dev-api.json` (5 MiB cap) and `~/.cache/opencode-9router-plus/models-dev-models.json` (1 MiB cap).
- Both `bun.lock` and `package-lock.json` exist. Avoid dependency edits unless lockfile policy is explicit.

## COMMANDS

```bash
bun install
bun test
bun run check
bun run typecheck
bun run lint
bun run format:check
bun run format
bun run knip
bun run build
bun tests/reasoning-runtime.smoke.ts
bun run clean
bun run prepublishOnly
opencode plugin opencode-9router-plus
npx opencode-9router-plus check
```
