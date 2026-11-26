import { describe, expect, it } from "vitest";
import { createDemoProject } from "@larkspur/ir";
import { minimaxH3Target } from "@larkspur/target-minimax-h3";
import {
  assembleProjectWithAI,
  buildAIProjectContext,
  normalizeProviderEndpoint,
  parseAIAssemblyResponse,
  parseProviderSSEText,
} from "@larkspur/ai";

describe("@larkspur/ai", () => {
  it("normalizes endpoints across OpenAI-compatible, Anthropic, and Gemini styles", () => {
    expect(normalizeProviderEndpoint("openai-compatible", "https://api.example.com", "gpt-4o")).toBe(
      "https://api.example.com/v1/chat/completions",
    );
    expect(normalizeProviderEndpoint("anthropic", "https://api.anthropic.com/v1", "claude-3-7")).toBe(
      "https://api.anthropic.com/v1/messages",
    );
    expect(normalizeProviderEndpoint("gemini", "https://generativelanguage.googleapis.com", "gemini-2.5-pro")).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent",
    );
  });

  it("extracts SSE streams cleanly", () => {
    const sse = [
      'data: {"choices":[{"delta":{"content":"Hello "}}]}',
      'data: {"choices":[{"delta":{"content":"Larkspur"}}]}',
      "data: [DONE]",
    ].join("\n");
    expect(parseProviderSSEText("openai-compatible", sse)).toBe("Hello Larkspur");
  });

  it("builds full AI context, runs assembly via mocked provider, and validates target rules", async () => {
    const project = createDemoProject();
    const compiled = minimaxH3Target.compile(project);
    const ctx = buildAIProjectContext(project, minimaxH3Target, compiled);

    expect(ctx.schema).toBe("larkspur-ai-context-v1");
    expect(ctx.segments).toHaveLength(2);
    expect(ctx.sourceHash).toBe(compiled.sourceHash);

    const fakeResponseBody = [
      `LARKSPUR_SOURCE_HASH: ${compiled.sourceHash}`,
      "<<<LARKSPUR_SEGMENT_0_BEGIN>>>",
      compiled.segments[0].nativePrompt.replace("Rain Overpass", "Rain Overpass").concat("\n"),
      "<<<LARKSPUR_SEGMENT_0_END>>>",
      "<<<LARKSPUR_SEGMENT_1_BEGIN>>>",
      "__LARKSPUR_NATIVE_FALLBACK__",
      "<<<LARKSPUR_SEGMENT_1_END>>>",
    ].join("\n");

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: fakeResponseBody } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );

    const result = await assembleProjectWithAI({
      project,
      target: minimaxH3Target,
      compiled,
      provider: {
        style: "openai-compatible",
        baseUrl: "https://api.example.com/v1",
        apiKey: "test-key",
        model: "gpt-4.1-mini",
        temperature: 0.2,
        maxOutputTokens: 2048,
        stream: false,
      },
      fetchImpl: mockFetch,
    });

    expect(result.appliedSegments).toEqual([0]);
    expect(result.fallbackSegments).toEqual([1]);
    expect(result.overrides[0]).toContain("subject_definitions:");

    expect(() =>
      parseAIAssemblyResponse(
        `LARKSPUR_SOURCE_HASH: ${"0".repeat(64)}\n<<<LARKSPUR_SEGMENT_0_BEGIN>>>\nhi\n<<<LARKSPUR_SEGMENT_0_END>>>`,
        compiled,
        minimaxH3Target,
      ),
    ).toThrow(/stale/i);
  });
});
