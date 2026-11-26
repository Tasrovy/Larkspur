import type { CompiledProjectResult, ModelTargetPlugin, ProjectIR } from "@larkspur/ir";
import { buildAIAssemblyRequest, buildAIProjectContext, parseAIAssemblyResponse } from "./context.js";
import { BUILTIN_DEFAULT_SKILL, type AIAssemblyResult, type AIProviderConfig, type AIProviderStyle } from "./types.js";

export function normalizeProviderEndpoint(style: AIProviderStyle, baseUrl: string, model: string): string {
  const substituted = baseUrl.trim().replace(/\{model\}/g, encodeURIComponent(model));
  let parsed: URL;
  try {
    parsed = new URL(substituted);
  } catch {
    throw new Error("AI API base URL must be a valid http:// or https:// URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("AI API base URL must use http:// or https://");
  }
  let path = parsed.pathname.replace(/\/+$/, "");
  if (style === "anthropic") {
    if (path === "" || path === "/v1") path = "/v1/messages";
  } else if (style === "gemini") {
    if (!path.includes(":generateContent") && !path.endsWith("/models")) {
      if (path === "" || path === "/v1beta") {
        path = `/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      }
    }
  } else {
    if (path === "" || path === "/v1") path = "/v1/chat/completions";
  }
  parsed.pathname = path || "/";
  return parsed.toString();
}

export function normalizeModelsEndpoint(style: AIProviderStyle, baseUrl: string): string {
  const parsed = new URL(baseUrl.trim());
  let path = parsed.pathname.replace(/\/+$/, "");
  if (style === "anthropic") {
    path = path.replace(/\/messages$/, "") || "/v1";
    if (!path.endsWith("/models")) path = `${path}/models`;
  } else if (style === "gemini") {
    path = path.replace(/\/models\/.*$/, "") || "/v1beta";
    if (!path.endsWith("/models")) path = `${path}/models`;
  } else {
    path = path.replace(/\/(chat\/completions|completions|responses)$/, "") || "/v1";
    if (!path.endsWith("/models")) path = `${path}/models`;
  }
  parsed.pathname = path;
  return parsed.toString();
}

function extractTextContent(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => (item && typeof item === "object" && "text" in item ? String((item as { text: unknown }).text ?? "") : ""))
      .join("");
  }
  return "";
}

export function buildProviderRequestPayload(
  config: AIProviderConfig,
  systemPrompt: string,
  userPrompt: string,
): Record<string, unknown> {
  const system = systemPrompt.trim() || BUILTIN_DEFAULT_SKILL.content;
  if (config.style === "openai-compatible") {
    return {
      model: config.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: userPrompt },
      ],
      temperature: config.temperature,
      max_tokens: config.maxOutputTokens,
      stream: Boolean(config.stream),
    };
  }
  if (config.style === "anthropic") {
    return {
      model: config.model,
      system,
      messages: [{ role: "user", content: userPrompt }],
      temperature: config.temperature,
      max_tokens: config.maxOutputTokens,
      stream: Boolean(config.stream),
    };
  }
  return {
    system_instruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature: config.temperature,
      maxOutputTokens: config.maxOutputTokens,
    },
  };
}

export function extractProviderResponseText(style: AIProviderStyle, data: Record<string, unknown>): string {
  let text = "";
  if (style === "openai-compatible") {
    const choices = data.choices as Array<{ message?: { content?: unknown }; text?: unknown }> | undefined;
    text = extractTextContent(choices?.[0]?.message?.content ?? choices?.[0]?.text ?? "");
  } else if (style === "anthropic") {
    text = extractTextContent(data.content);
  } else {
    const candidates = data.candidates as Array<{ content?: { parts?: unknown } }> | undefined;
    text = extractTextContent(candidates?.[0]?.content?.parts);
  }
  if (!text.trim()) {
    throw new Error("AI provider returned empty text content");
  }
  return text.trim();
}

export function parseProviderSSEText(style: AIProviderStyle, sseBody: string): string {
  const chunks: string[] = [];
  for (const rawLine of sseBody.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(payload) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (style === "openai-compatible") {
      const choices = data.choices as Array<{ delta?: { content?: unknown }; message?: { content?: unknown } }> | undefined;
      const piece = extractTextContent(choices?.[0]?.delta?.content ?? choices?.[0]?.message?.content ?? "");
      if (piece) chunks.push(piece);
    } else if (style === "anthropic") {
      const delta = data.delta as { text?: unknown } | undefined;
      if (typeof delta?.text === "string") chunks.push(delta.text);
    } else {
      const candidates = data.candidates as Array<{ content?: { parts?: unknown } }> | undefined;
      const piece = extractTextContent(candidates?.[0]?.content?.parts);
      if (piece) chunks.push(piece);
    }
  }
  const merged = chunks.join("").trim();
  if (!merged) {
    throw new Error("AI provider SSE stream did not emit any text");
  }
  return merged;
}

function providerHeaders(style: AIProviderStyle, apiKey: string): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const key = apiKey.trim();
  if (!key) return headers;
  if (style === "anthropic") {
    headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
  } else if (style === "gemini") {
    headers["x-goog-api-key"] = key;
  } else {
    headers["Authorization"] = `Bearer ${key}`;
  }
  return headers;
}

export async function listProviderModels(
  style: AIProviderStyle,
  baseUrl: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  const endpoint = normalizeModelsEndpoint(style, baseUrl);
  const res = await fetchImpl(endpoint, {
    method: "GET",
    headers: providerHeaders(style, apiKey),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch models (${res.status}): ${(await res.text()).slice(0, 300)}`);
  }
  const data = (await res.json()) as Record<string, unknown>;
  if (style === "gemini") {
    const models = (data.models as Array<{ name?: string }> | undefined) ?? [];
    return models
      .map((m) => String(m.name ?? "").replace(/^models\//, ""))
      .filter(Boolean)
      .sort();
  }
  const list = (data.data as Array<{ id?: string }> | undefined) ?? [];
  return list.map((m) => String(m.id ?? "")).filter(Boolean).sort();
}

export async function callAIProvider(
  config: AIProviderConfig,
  systemPrompt: string,
  userPrompt: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  let endpoint = normalizeProviderEndpoint(config.style, config.baseUrl, config.model);
  if (config.stream && config.style === "gemini" && endpoint.includes(":generateContent")) {
    endpoint = endpoint.replace(":generateContent", ":streamGenerateContent");
    endpoint += endpoint.includes("?") ? "&alt=sse" : "?alt=sse";
  }
  const body = buildProviderRequestPayload(config, systemPrompt, userPrompt);
  const res = await fetchImpl(endpoint, {
    method: "POST",
    headers: providerHeaders(config.style, config.apiKey),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`AI provider error (${res.status}): ${(await res.text()).slice(0, 400)}`);
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (config.stream || contentType.includes("text/event-stream")) {
    const sse = await res.text();
    return parseProviderSSEText(config.style, sse);
  }
  const json = (await res.json()) as Record<string, unknown>;
  return extractProviderResponseText(config.style, json);
}

export async function assembleProjectWithAI(options: {
  project: ProjectIR;
  target: ModelTargetPlugin;
  compiled: CompiledProjectResult;
  provider: AIProviderConfig;
  skillContent?: string;
  extraInstruction?: string;
  fetchImpl?: typeof fetch;
}): Promise<AIAssemblyResult> {
  const context = buildAIProjectContext(options.project, options.target, options.compiled);
  const requestText = buildAIAssemblyRequest(context, options.extraInstruction ?? "");
  const rawText = await callAIProvider(
    options.provider,
    options.skillContent?.trim() || BUILTIN_DEFAULT_SKILL.content,
    requestText,
    options.fetchImpl ?? fetch,
  );
  const parsed = parseAIAssemblyResponse(rawText, options.compiled, options.target);
  return {
    ...parsed,
    rawText,
    requestText,
    context,
  };
}
