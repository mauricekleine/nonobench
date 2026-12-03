import { expect, test } from "bun:test";
import evidence from "./effort-levels.json";
import catalogFixture from "./fixtures/effort-catalog.json";
import { buildEffortEvidence } from "./refresh-effort-levels";
import { refreshableFamilies } from "./refreshable-families";

test("every declared family has evidence under its stable alias and exact model ID", () => {
  const identities = (families: Record<string, { modelId: string }>) =>
    Object.fromEntries(Object.entries(families).map(([family, { modelId }]) => [family, modelId]));
  expect(identities(evidence.families)).toEqual(identities(refreshableFamilies));
});

test("refresh keys a dated catalog model by its stable alias and keeps native effort order", () => {
  const declarations = {
    "deepseek-v4-pro": refreshableFamilies["deepseek-v4-pro"],
    "mistral-medium-3.5": refreshableFamilies["mistral-medium-3.5"],
  };
  expect(buildEffortEvidence(catalogFixture, declarations)).toEqual({
    "deepseek-v4-pro": {
      modelId: "deepseek/deepseek-v4-pro-0813",
      supportedEfforts: ["max", "none", "low", "high"],
      defaultEffort: "high",
      mandatory: false,
      supportsMaxTokens: true,
      levels: ["low", "high", "max"],
    },
    "mistral-medium-3.5": {
      modelId: "mistralai/mistral-medium-3-5",
      supportedEfforts: ["high", "none"],
      defaultEffort: null,
      mandatory: null,
      supportsMaxTokens: false,
      levels: [],
    },
  });
});
