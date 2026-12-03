import { refreshableFamilies, type RefreshableFamily } from "./refreshable-families";

type CatalogModel = {
  id: string;
  reasoning?: {
    supported_efforts?: string[] | null;
    default_effort?: string;
    mandatory?: boolean;
    supports_max_tokens?: boolean;
  };
};
type EffortEvidence = {
  modelId: string;
  supportedEfforts: string[] | null;
  defaultEffort: string | null;
  mandatory: boolean | null;
  supportsMaxTokens: boolean;
  levels: string[];
};

const order = ["minimal", "low", "medium", "high", "xhigh", "max"];

export function buildEffortEvidence(
  catalog: readonly CatalogModel[],
  declarations: Record<string, RefreshableFamily> = refreshableFamilies,
): Record<string, EffortEvidence> {
  const byId = new Map(catalog.map((model) => [model.id, model]));
  const families = new Map<string, EffortEvidence>();
  for (const [family, { modelId, nativeLevels }] of Object.entries(declarations)) {
    const model = byId.get(modelId);
    if (!model) throw new Error(`Missing catalog model ${modelId}`);
    const reasoning = model.reasoning;
    const supported = reasoning?.supported_efforts;
    const effortControl =
      Array.isArray(supported) &&
      supported.some((level) => level !== "none") &&
      !(supported.length === 2 && supported.includes("high") && supported.includes("none"));
    const levels = effortControl
      ? order.filter(
          (level) => supported.includes(level) && (!nativeLevels || nativeLevels.includes(level)),
        )
      : [];
    families.set(family, {
      modelId,
      supportedEfforts: supported ?? null,
      defaultEffort: reasoning?.default_effort ?? null,
      mandatory: reasoning?.mandatory ?? null,
      supportsMaxTokens: reasoning?.supports_max_tokens ?? false,
      levels,
    });
  }
  return Object.fromEntries(families);
}

// Public, unauthenticated catalog only. This prepares configs; it never calls a model.
if (import.meta.main) {
  const source = "https://openrouter.ai/api/v1/models";
  const response = await fetch(source);
  if (!response.ok) throw new Error(`OpenRouter catalog returned HTTP ${response.status}`);
  const catalog = (await response.json()) as { data: CatalogModel[] };
  const families = buildEffortEvidence(catalog.data);
  await Bun.write(
    new URL("./effort-levels.json", import.meta.url),
    JSON.stringify({ source, fetchedAt: new Date().toISOString(), families }, null, 2) + "\n",
  );
  console.log(`Recorded effort evidence for ${Object.keys(families).length} current families.`);
}
