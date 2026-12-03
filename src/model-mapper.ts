import {
  type ModelVariants,
  resolveReasoningVariants,
} from "./capability-resolver.js";
import { NINE_ROUTER_LLM_CATALOG } from "./generated/9router-llm-catalog.js";
import { matchLlmCatalogRoute } from "./llm-catalog.js";
import type { ModelsDevClient, ModelsDevModel } from "./models-dev.js";
export interface OpenCodeModelEntry {
  id?: string;
  name?: string;
  family?: string;
  release_date?: string;
  attachment?: boolean;
  reasoning?: boolean;
  temperature?: boolean;
  tool_call?: boolean;
  cost?: { input: number; output: number };
  limit?: { context: number; output: number };
  modalities?: { input: string[]; output: string[] };
  variants?: Partial<
    Record<
      keyof ModelVariants,
      | NonNullable<ModelVariants[keyof ModelVariants]>
      | { readonly disabled: true }
    >
  >;
}
export interface LiveModelRecord {
  id: string;
  live?: {
    name?: unknown;
    owned_by?: unknown;
    capabilities?: {
      reasoning?: unknown;
      tools?: unknown;
      vision?: unknown;
      pdf?: unknown;
      contextWindow?: unknown;
      maxOutput?: unknown;
      thinkingFormat?: unknown;
      thinkingCanDisable?: unknown;
      thinkingRange?: unknown;
      thinkingEffortSupported?: unknown;
    } & Record<string, unknown>;
    context_length?: unknown;
    max_completion_tokens?: unknown;
    thinking_levels?: unknown;
  };
}
const defaults = (): OpenCodeModelEntry => ({
  attachment: false,
  reasoning: false,
  temperature: false,
  tool_call: false,
});
export function configVariants(
  active: ModelVariants = {},
): NonNullable<OpenCodeModelEntry["variants"]> {
  const variants: NonNullable<OpenCodeModelEntry["variants"]> = {};
  for (const key of [
    "none",
    "minimal",
    "low",
    "medium",
    "high",
    "xhigh",
    "max",
    "ultra",
    "thinking",
  ] as const)
    variants[key] = active[key] ?? { disabled: true };
  return variants;
}
const string = (v: unknown) =>
  typeof v === "string" &&
  v.length <= 512 &&
  v === v.trim() &&
  ![...v].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
    ? v
    : undefined;
const ownValue = (v: unknown, key: string): unknown => {
  if (!v || typeof v !== "object") return;
  const descriptor = Object.getOwnPropertyDescriptor(v, key);
  return descriptor && "value" in descriptor ? descriptor.value : undefined;
};
const bool = (v: unknown) =>
  v === true || v === "true"
    ? true
    : v === false || v === "false"
      ? false
      : undefined;
const positive = (v: unknown) => {
  const n =
    typeof v === "number"
      ? v
      : typeof v === "string" && /^[0-9]+$/.test(v)
        ? Number(v)
        : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
};
const liveLimit = (record: NonNullable<LiveModelRecord["live"]>) => {
  const caps = ownValue(record, "capabilities");
  const pair = (context: unknown, output: unknown) => {
    const a = positive(context),
      b = positive(output);
    return a && b ? { context: a, output: b } : undefined;
  };
  return (
    pair(ownValue(caps, "contextWindow"), ownValue(caps, "maxOutput")) ??
    pair(
      ownValue(record, "context_length"),
      ownValue(record, "max_completion_tokens"),
    )
  );
};
const number = (v: unknown, max: number, integer = false) =>
  typeof v === "number" &&
  Number.isFinite(v) &&
  v >= (integer ? 1 : 0) &&
  v <= max &&
  (!integer || Number.isSafeInteger(v))
    ? v
    : undefined;
const modalities = (v: unknown) => {
  if (!v || typeof v !== "object") return;
  const x = v as any;
  const valid = (a: unknown) =>
    Array.isArray(a) &&
    a.length &&
    a.length <= 16 &&
    new Set(a).size === a.length &&
    a.every(
      (s) =>
        typeof s === "string" &&
        s.length <= 64 &&
        s === s.trim() &&
        ["text", "audio", "image", "video", "pdf"].includes(s),
    );
  return valid(x.input) && valid(x.output)
    ? { input: x.input, output: x.output }
    : undefined;
};
function project(
  a: ModelsDevModel | null,
  b: ModelsDevModel | null,
  extended: boolean,
): OpenCodeModelEntry {
  const out: OpenCodeModelEntry = {};
  for (const key of ["name", "family", "release_date"] as const) {
    const v = string(a?.[key]) ?? string(b?.[key]);
    if (v) out[key] = v;
  }
  for (const [key, max, integer] of [
    ["cost", 1_000_000, false],
    ["limit", 10_000_000, true],
  ] as const) {
    if (key === "limit" && extended) continue;
    const compound = (value: any) => {
      const one = number(
          value?.[key === "cost" ? "input" : "context"],
          max,
          integer,
        ),
        two = number(value?.output, max, integer);
      return one !== undefined && two !== undefined
        ? ([one, two] as const)
        : undefined;
    };
    const values = compound(a?.[key]) ?? compound(b?.[key]);
    if (values)
      (out as any)[key] =
        key === "cost"
          ? { input: values[0], output: values[1] }
          : { context: values[0], output: values[1] };
  }
  const mode = modalities(a?.modalities) ?? modalities(b?.modalities);
  if (mode) out.modalities = mode;
  return out;
}
const EXTENDED_SUFFIX = "[1m]";
const OWNER_NAMES: Readonly<Record<string, string>> = Object.freeze({
  codex: "OpenAI Codex",
  commandcode: "Command Code",
  claude: "Claude Code",
  openai: "OpenAI",
  github: "GitHub Copilot",
  deepseek: "DeepSeek",
  "grok-cli": "Grok Build",
  "gemini-cli": "Gemini CLI",
});

export async function resolveModel(
  input: string | LiveModelRecord,
  client: ModelsDevClient,
): Promise<OpenCodeModelEntry> {
  const record = typeof input === "string" ? null : input;
  const fullId = typeof input === "string" ? input : input.id;
  const extended = fullId.endsWith(EXTENDED_SUFFIX);
  const safeTemplate = (): OpenCodeModelEntry => ({
    ...defaults(),
    id: fullId,
    name: fullId,
    variants: configVariants(),
  });
  try {
    const route = matchLlmCatalogRoute(fullId, NINE_ROUTER_LLM_CATALOG);
    let data: {
      providerModel: ModelsDevModel | null;
      modelOnly: ModelsDevModel | null;
    } = { providerModel: null, modelOnly: null };
    try {
      data = route
        ? await client.lookupCanonical(
            route.canonicalProvider ?? route.providerId,
            `${route.canonicalProvider ?? route.providerId}/${route.canonicalModelId ?? route.model.upstreamModelId ?? route.modelId}`,
          )
        : {
            providerModel: null,
            modelOnly: await client.lookupUniqueLeaf(
              fullId,
              extended ? fullId.slice(0, -EXTENDED_SUFFIX.length) : undefined,
            ),
          };
    } catch {}
    const entry: OpenCodeModelEntry = {
      ...defaults(),
      ...project(data.providerModel, data.modelOnly, extended),
      id: fullId,
    };
    const liveValue = record && ownValue(record, "live");
    const live = liveValue && typeof liveValue === "object" ? liveValue : null;
    const capabilities = live && ownValue(live, "capabilities");
    const liveReasoning = bool(ownValue(capabilities, "reasoning"));
    entry.reasoning =
      liveReasoning ?? route?.model.reasoning?.reasoning === true;
    entry.tool_call = bool(ownValue(capabilities, "tools")) ?? false;
    entry.attachment =
      bool(ownValue(capabilities, "vision")) === true ||
      bool(ownValue(capabilities, "pdf")) === true;
    entry.temperature = false;
    const limit =
      live && liveLimit(live as NonNullable<LiveModelRecord["live"]>);
    if (limit) entry.limit = limit;
    entry.variants = configVariants(
      resolveReasoningVariants({
        routeId: fullId,
        reasoning: entry.reasoning,
        live: capabilities,
        liveLevels: live && ownValue(live, "thinking_levels"),
        catalog: NINE_ROUTER_LLM_CATALOG,
      }),
    );
    const slash = fullId.indexOf("/");
    const alias = slash > 0 ? fullId.slice(0, slash) : "";
    const owners = NINE_ROUTER_LLM_CATALOG.routeOwners;
    const owner = Object.hasOwn(owners, alias) ? owners[alias] : undefined;
    const label =
      slash === -1 && ownValue(live, "owned_by") === "combo"
        ? "Combo"
        : owner
          ? ((Object.hasOwn(OWNER_NAMES, owner)
              ? OWNER_NAMES[owner]
              : undefined) ??
            owner.replace(
              /(^|-)([a-z])/g,
              (_, separator, initial: string) =>
                `${separator ? " " : ""}${initial.toUpperCase()}`,
            ))
          : alias;
    const tag = label ? ` (${label})` : "";
    const name =
      (live && string(ownValue(live, "name"))) ?? entry.name ?? fullId;
    const baseName =
      tag && name.endsWith(tag) ? name.slice(0, -tag.length) : name;
    entry.name = `${baseName}${extended && !baseName.includes(EXTENDED_SUFFIX) ? ` ${EXTENDED_SUFFIX}` : ""}${tag}`;
    return entry;
  } catch {
    return safeTemplate();
  }
}
