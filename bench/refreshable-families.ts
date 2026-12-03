export type RefreshableFamily = {
  modelId: string;
  outputMode?: "json_schema" | "text";
  stream?: boolean;
  providerTimeLimit?: { seconds: number; note: string };
  // Lab-documented subset of catalog efforts. Cite the lab beside any override.
  nativeLevels?: readonly string[];
};

// The keys are stable benchmark aliases, including for dated OpenRouter IDs.
export const refreshableFamilies = {
  "claude-opus-5.5": { modelId: "anthropic/claude-opus-5.5" },
  "claude-fable-5.1": { modelId: "anthropic/claude-fable-5.1", outputMode: "text" },
  "claude-sonnet-5.5": { modelId: "anthropic/claude-sonnet-5.5" },
  "claude-haiku-5.5": { modelId: "anthropic/claude-haiku-5.5" },
  "gpt-6-sol": { modelId: "openai/gpt-6-sol" },
  "gpt-6-luna": { modelId: "openai/gpt-6-luna" },
  "gpt-6-astra": { modelId: "openai/gpt-6-astra" },
  "gpt-5.6-sol": { modelId: "openai/gpt-5.6-sol" },
  "gpt-6.1-sol": { modelId: "openai/gpt-6.1-sol" },
  "gpt-6.1-terra": { modelId: "openai/gpt-6.1-terra" },
  "gemini-3.8-flash": { modelId: "google/gemini-3.8-flash" },
  "gemini-4-argon": { modelId: "google/gemini-4-argon" },
  "grok-4.7": { modelId: "x-ai/grok-4.7" },
  "deepseek-v4-pro": { modelId: "deepseek/deepseek-v4-pro-0813", outputMode: "text" },
  "deepseek-v4.1-flash": { modelId: "deepseek/deepseek-v4.1-flash", outputMode: "text" },
  "qwen3.8-max": { modelId: "qwen/qwen3.8-max-0902", outputMode: "text" },
  "qwen3.8-27b": { modelId: "qwen/qwen3.8-27b", outputMode: "text" },
  "glm-5.3": { modelId: "z-ai/glm-5.3", outputMode: "text" },
  "glm-5.3-flash": { modelId: "z-ai/glm-5.3-flash", outputMode: "text" },
  "kimi-k3": { modelId: "moonshotai/kimi-k3", outputMode: "text" },
  "kimi-k3.1-pro": { modelId: "moonshotai/kimi-k3.1-pro", outputMode: "text" },
  "muse-spark-1.3": {
    modelId: "meta/muse-spark-1.3",
    outputMode: "text",
    stream: true,
    providerTimeLimit: {
      seconds: 300,
      note: "Meta's API ends requests after about 5 minutes, before the model answered",
    },
  },
  "muse-wonder": { modelId: "meta/muse-wonder", outputMode: "text", stream: true },
  "mistral-medium-3.5": { modelId: "mistralai/mistral-medium-3-5", outputMode: "text" },
  "qwen3.8-flash": { modelId: "qwen/qwen3.8-flash", outputMode: "text" },
  "mimo-v2.6-pro": { modelId: "xiaomi/mimo-v2.6-pro" },
  "mimo-v2.6-flash": { modelId: "xiaomi/mimo-v2.6-flash" },
  "seed-2.1-turbo": { modelId: "bytedance-seed/seed-2-1-turbo" },
} satisfies Record<string, RefreshableFamily>;
