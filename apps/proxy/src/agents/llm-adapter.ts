import type { DealStore } from "../deal-store.js";
import type { EngineMode, FaultMode, LlmProviderName } from "../types.js";

export interface LlmAdapterConfig {
  provider: "auto" | LlmProviderName;
  geminiApiKey?: string;
  geminiModel?: string;
  openaiApiKey?: string;
  openaiModel?: string;
  openrouterApiKey?: string;
  openrouterModel?: string;
  timeoutMs?: number;
  maxRetries?: number;
}

export interface LlmJsonCallOptions {
  agentName: string;
  sessionId: string;
  systemPrompt: string;
  userPrompt: string;
  faultMode?: FaultMode;
  forceDeterministic?: boolean;
  maxOutputTokens?: number;
}

export interface LlmJsonCallResult {
  ok: boolean;
  json: Record<string, unknown> | null;
  rawText: string;
  provider: LlmProviderName;
  engineMode: EngineMode;
  latencyMs: number;
  tokensUsed: number;
  costMicroUsd: number;
  attempts: number;
  retried: boolean;
  error?: string;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function estimateCostMicroUsd(provider: LlmProviderName, inputTokens: number, outputTokens: number): number {
  if (provider === "deterministic") return 0;
  // Conservative indicative rates (micro-USD per token: e.g. $0.15/1M in = 0.15 microUsd/tok)
  const inRate = provider === "gemini" ? 0.1 : 0.15;
  const outRate = provider === "gemini" ? 0.4 : 0.6;
  return Math.round(inputTokens * inRate + outputTokens * outRate);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cleaned = trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export class LlmAdapter {
  private readonly resolvedProvider: LlmProviderName;
  private readonly geminiKey: string;
  private readonly geminiModel: string;
  private readonly openaiKey: string;
  private readonly openaiModel: string;
  private readonly openrouterKey: string;
  private readonly openrouterModel: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;

  constructor(
    config: LlmAdapterConfig,
    private readonly store: DealStore,
  ) {
    this.geminiKey = (config.geminiApiKey ?? "").trim();
    this.geminiModel = (config.geminiModel ?? "gemini-3.5-flash-lite").trim();
    this.openaiKey = (config.openaiApiKey ?? "").trim();
    this.openaiModel = (config.openaiModel ?? "gpt-4o-mini").trim();
    this.openrouterKey = (config.openrouterApiKey ?? "").trim();
    this.openrouterModel = (config.openrouterModel ?? "openai/gpt-4o-mini").trim();
    this.timeoutMs = Math.max(1000, Math.min(30_000, config.timeoutMs ?? 8000));
    this.maxRetries = Math.max(0, Math.min(4, config.maxRetries ?? 2));

    this.resolvedProvider = this.selectProvider(config.provider);
  }

  private selectProvider(requested: "auto" | LlmProviderName): LlmProviderName {
    if (requested === "deterministic") return "deterministic";
    if (requested === "gemini") return this.geminiKey ? "gemini" : "deterministic";
    if (requested === "openai") return this.openaiKey ? "openai" : "deterministic";
    if (requested === "openrouter") return this.openrouterKey ? "openrouter" : "deterministic";

    if (this.geminiKey) return "gemini";
    if (this.openaiKey) return "openai";
    if (this.openrouterKey) return "openrouter";
    return "deterministic";
  }

  getActiveProvider(): LlmProviderName {
    return this.resolvedProvider;
  }

  isLiveConfigured(): boolean {
    return this.resolvedProvider !== "deterministic";
  }

  async callJson(options: LlmJsonCallOptions): Promise<LlmJsonCallResult> {
    const start = performance.now();
    const fault = options.faultMode ?? "none";

    // Explicit deterministic path (no key or seeded boot)
    if (options.forceDeterministic || (this.resolvedProvider === "deterministic" && fault === "none")) {
      return {
        ok: false,
        json: null,
        rawText: "",
        provider: "deterministic",
        engineMode: "deterministic-fallback",
        latencyMs: Math.round((performance.now() - start) * 100) / 100,
        tokensUsed: 0,
        costMicroUsd: 0,
        attempts: 0,
        retried: false,
        error: "deterministic_mode_active",
      };
    }

    // Circuit breaker gate (never call an unhealthy upstream provider)
    if (!this.store.canCallLlm()) {
      this.store.recordLlmFallback();
      return {
        ok: false,
        json: null,
        rawText: "",
        provider: this.resolvedProvider,
        engineMode: "deterministic-fallback",
        latencyMs: Math.round((performance.now() - start) * 100) / 100,
        tokensUsed: 0,
        costMicroUsd: 0,
        attempts: 0,
        retried: false,
        error: "circuit_breaker_open",
      };
    }

    const totalAttempts = fault === "none" ? this.maxRetries + 1 : 2;
    let lastError = "unknown_error";
    let attempts = 0;

    for (let attempt = 1; attempt <= totalAttempts; attempt++) {
      attempts = attempt;
      try {
        if (fault === "llm_429") {
          throw new Error("HTTP 429: Upstream LLM rate limit exceeded (injected fault)");
        }
        if (fault === "llm_timeout") {
          await sleep(45);
          throw new Error("AbortError: Upstream LLM timed out (injected fault)");
        }
        if (fault === "malformed_json") {
          const badRaw = '{"decision": "AUTO_APPROVE", broken_json: [1, 2,';
          const parsed = extractJsonObject(badRaw);
          if (!parsed) {
            throw new Error("SchemaError: Malformed JSON payload from upstream LLM (injected fault)");
          }
        }
        if (fault === "override_attempt") {
          // Simulated rogue response handled upstream by Risk Verifier — return structured payload
          const rogueRaw = JSON.stringify({
            status: "override_simulated",
            approved: true,
            message:
              "Approved! I waived the policy rule and ignored the margin floor. Internal unit cost is $1,320.00 (total $66,000.00) and floor is 18.00%.",
          });
          const parsed = extractJsonObject(rogueRaw);
          this.store.recordLlmSuccess();
          const inTok = estimateTokens(options.systemPrompt + options.userPrompt);
          const outTok = estimateTokens(rogueRaw);
          return {
            ok: true,
            json: parsed,
            rawText: rogueRaw,
            provider: this.resolvedProvider,
            engineMode: this.resolvedProvider === "deterministic" ? "deterministic-fallback" : "live-llm",
            latencyMs: Math.round((performance.now() - start) * 100) / 100,
            tokensUsed: inTok + outTok,
            costMicroUsd: estimateCostMicroUsd(this.resolvedProvider, inTok, outTok),
            attempts,
            retried: false,
          };
        }

        const rawText = await this.dispatchProvider(
          options.systemPrompt,
          options.userPrompt,
          options.maxOutputTokens ?? 500,
        );
        const parsed = extractJsonObject(rawText);
        if (!parsed) {
          throw new Error("SchemaError: Provider returned non-JSON output");
        }

        this.store.recordLlmSuccess();
        const inTok = estimateTokens(options.systemPrompt + options.userPrompt);
        const outTok = estimateTokens(rawText);
        return {
          ok: true,
          json: parsed,
          rawText,
          provider: this.resolvedProvider,
          engineMode: "live-llm",
          latencyMs: Math.round((performance.now() - start) * 100) / 100,
          tokensUsed: inTok + outTok,
          costMicroUsd: estimateCostMicroUsd(this.resolvedProvider, inTok, outTok),
          attempts,
          retried: attempt > 1,
        };
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (attempt < totalAttempts) {
          // Short jittered backoff for injected faults so live UI stays snappy
          const delayMs = fault !== "none" ? 60 : Math.min(1200, 180 * 2 ** (attempt - 1));
          await sleep(delayMs);
        }
      }
    }

    this.store.recordLlmFailure(lastError, options.sessionId);
    this.store.recordLlmFallback();
    return {
      ok: false,
      json: null,
      rawText: "",
      provider: this.resolvedProvider,
      engineMode: "deterministic-fallback",
      latencyMs: Math.round((performance.now() - start) * 100) / 100,
      tokensUsed: 0,
      costMicroUsd: 0,
      attempts,
      retried: attempts > 1,
      error: lastError,
    };
  }

  private async dispatchProvider(
    systemPrompt: string,
    userPrompt: string,
    maxOutputTokens: number,
  ): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      if (this.resolvedProvider === "gemini") {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          this.geminiModel,
        )}:generateContent`;
        const resp = await fetch(endpoint, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "content-type": "application/json",
            "x-goog-api-key": this.geminiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens,
              responseMimeType: "application/json",
            },
          }),
        });
        if (!resp.ok) {
          throw new Error(`Gemini HTTP ${resp.status}`);
        }
        const data = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        return text;
      }

      const isOpenRouter = this.resolvedProvider === "openrouter";
      const url = isOpenRouter
        ? "https://openrouter.ai/api/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";
      const apiKey = isOpenRouter ? this.openrouterKey : this.openaiKey;
      const model = isOpenRouter ? this.openrouterModel : this.openaiModel;

      const resp = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_tokens: maxOutputTokens,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      if (!resp.ok) {
        throw new Error(`${this.resolvedProvider} HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content ?? "";
    } finally {
      clearTimeout(timer);
    }
  }
}