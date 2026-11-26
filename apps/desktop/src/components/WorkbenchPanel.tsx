import React, { useEffect, useState } from "react";
import { Bot, Check, Code2, Copy, Cpu, FileJson, RefreshCw, RotateCcw, Sparkles } from "lucide-react";
import { buildAIProjectContext, type AIProviderStyle } from "@larkspur/ai";
import { useProjectStore } from "../store/useProjectStore";
import type { McpConfigPayload } from "../env";

export const WorkbenchPanel: React.FC = () => {
  const {
    project,
    filePath,
    activeTargetId,
    workbenchTab,
    compileOutcome,
    aiProvider,
    aiModels,
    skills,
    selectedSkillId,
    aiExtraInstruction,
    aiBusy,
    aiError,
    setWorkbenchTab,
    setSegmentOverride,
    clearSegmentOverride,
    updateAIProvider,
    setSelectedSkillId,
    setAIExtraInstruction,
    fetchAIModels,
    runAIAssembly,
    getActiveTarget,
    setStatusMessage,
  } = useProjectStore();

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editingSegment, setEditingSegment] = useState<number | null>(null);
  const [editBuffer, setEditBuffer] = useState("");
  const [mcpConfig, setMcpConfig] = useState<McpConfigPayload | null>(null);
  const [showAIContext, setShowAIContext] = useState(false);

  const target = getActiveTarget();

  useEffect(() => {
    if (workbenchTab !== "mcp") return;
    if (window.larkspur) {
      void window.larkspur.getMcpConfig(filePath).then(setMcpConfig);
    } else {
      const args = filePath
        ? ["packages/mcp/dist/cli.js", "--project", filePath]
        : ["packages/mcp/dist/cli.js"];
      setMcpConfig({
        cliPath: "packages/mcp/dist/cli.js",
        cliExists: true,
        projectPath: filePath,
        configJson: JSON.stringify(
          { mcpServers: { larkspur: { command: "node", args } } },
          null,
          2,
        ),
      });
    }
  }, [workbenchTab, filePath]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setStatusMessage("Copied to clipboard.");
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      setStatusMessage("Clipboard copy failed.");
    }
  };

  return (
    <section className="workbench">
      <div className="tabs">
        <button
          className={`tab-btn ${workbenchTab === "compiled" ? "active" : ""}`}
          onClick={() => setWorkbenchTab("compiled")}
        >
          <Sparkles size={13} /> Compiled Prompts
        </button>
        <button
          className={`tab-btn ${workbenchTab === "ai" ? "active" : ""}`}
          onClick={() => setWorkbenchTab("ai")}
        >
          <Bot size={13} /> AI Assembly Studio
        </button>
        <button
          className={`tab-btn ${workbenchTab === "mcp" ? "active" : ""}`}
          onClick={() => setWorkbenchTab("mcp")}
        >
          <Cpu size={13} /> MCP Server
        </button>
        <button
          className={`tab-btn ${workbenchTab === "bundle" ? "active" : ""}`}
          onClick={() => setWorkbenchTab("bundle")}
        >
          <FileJson size={13} /> Job Bundle (.larkjob)
        </button>
      </div>

      <div className="scroll-area">
        {compileOutcome.error && (
          <div className="error-banner">
            <strong>Validation / Compile Error:</strong> {compileOutcome.error}
          </div>
        )}

        {workbenchTab === "compiled" && compileOutcome.compiled && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <span className="badge accent">{compileOutcome.compiled.targetName}</span>
                <span className="badge">Hash: {compileOutcome.compiled.sourceHash.slice(0, 10)}</span>
                <span className="badge">Total: {compileOutcome.compiled.totalVisibleFrames} frames</span>
              </div>
              <button onClick={() => void copyText("all", compileOutcome.compiled!.combinedPreviewText)}>
                {copiedKey === "all" ? <Check size={12} /> : <Copy size={12} />} Copy All
              </button>
            </div>

            {compileOutcome.compiled.segments.map((seg) => {
              const idx = seg.plan.segmentIndex;
              const isEditing = editingSegment === idx;
              return (
                <div key={idx} className="segment-card">
                  <div className="segment-card-header">
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <strong>Segment {idx + 1}</strong>
                      <span className="badge">
                        {seg.plan.startSeconds.toFixed(2)}s–{seg.plan.endSeconds.toFixed(2)}s
                      </span>
                      <span className="badge teal">Visible {seg.plan.requestedFrames}f</span>
                      {seg.plan.lockedFrames > 0 && (
                        <span className="badge accent">Locked {seg.plan.lockedFrames}f ({seg.plan.contextMode})</span>
                      )}
                      <span className="badge">Gen {seg.plan.generationFrames}f</span>
                      {seg.hasOverride && (
                        <span className="badge amber">Override ({seg.overrideSource ?? "manual"})</span>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      {seg.hasOverride && (
                        <button onClick={() => clearSegmentOverride(idx)} title="Restore deterministic native prompt">
                          <RotateCcw size={12} /> Reset
                        </button>
                      )}
                      {!isEditing ? (
                        <button
                          onClick={() => {
                            setEditingSegment(idx);
                            setEditBuffer(seg.effectivePrompt);
                          }}
                        >
                          Edit Override
                        </button>
                      ) : (
                        <>
                          <button
                            className="primary"
                            onClick={() => {
                              setSegmentOverride(idx, editBuffer, "manual");
                              setEditingSegment(null);
                            }}
                          >
                            Apply
                          </button>
                          <button onClick={() => setEditingSegment(null)}>Cancel</button>
                        </>
                      )}
                      <button onClick={() => void copyText(`seg-${idx}`, seg.effectivePrompt)}>
                        {copiedKey === `seg-${idx}` ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    </div>
                  </div>

                  {seg.references.length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                      {seg.references.map((r) => (
                        <span key={`${r.slotType}-${r.slotIndex}-${r.assetId}`} className="badge">
                          {r.label} → {r.role}
                        </span>
                      ))}
                    </div>
                  )}

                  {seg.warnings.length > 0 && (
                    <div className="error-banner" style={{ marginBottom: 8 }}>
                      {seg.warnings.join(" | ")}
                    </div>
                  )}

                  {isEditing ? (
                    <textarea
                      style={{ minHeight: 150, fontFamily: "var(--font-mono)", fontSize: 12 }}
                      value={editBuffer}
                      onChange={(e) => setEditBuffer(e.target.value)}
                    />
                  ) : (
                    <pre className="prompt-pre">{seg.effectivePrompt}</pre>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {workbenchTab === "ai" && (
          <div>
            {aiError && <div className="error-banner">{aiError}</div>}
            <div className="field-row">
              <div className="field">
                <label>API Provider Style</label>
                <select
                  value={aiProvider.style}
                  onChange={(e) => updateAIProvider({ style: e.target.value as AIProviderStyle })}
                >
                  <option value="openai-compatible">OpenAI-compatible Chat Completions</option>
                  <option value="anthropic">Anthropic Messages</option>
                  <option value="gemini">Gemini generateContent</option>
                </select>
              </div>
              <div className="field">
                <label>Base URL</label>
                <input
                  type="text"
                  value={aiProvider.baseUrl}
                  onChange={(e) => updateAIProvider({ baseUrl: e.target.value })}
                  placeholder="https://api.openai.com/v1"
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label>API Key</label>
                <input
                  type="password"
                  value={aiProvider.apiKey}
                  onChange={(e) => updateAIProvider({ apiKey: e.target.value })}
                  placeholder="sk-..."
                />
              </div>
              <div className="field">
                <label>Model</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    type="text"
                    list="larkspur-ai-models"
                    value={aiProvider.model}
                    onChange={(e) => updateAIProvider({ model: e.target.value })}
                  />
                  <datalist id="larkspur-ai-models">
                    {aiModels.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                  <button onClick={() => void fetchAIModels()} disabled={aiBusy} title="Fetch model list">
                    <RefreshCw size={12} />
                  </button>
                </div>
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label>Director Assembly Skill</label>
                <select value={selectedSkillId} onChange={(e) => setSelectedSkillId(e.target.value)}>
                  {skills.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.source})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Temperature / Max Tokens</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    type="number"
                    min={0}
                    max={2}
                    step={0.1}
                    value={aiProvider.temperature}
                    onChange={(e) => updateAIProvider({ temperature: Number(e.target.value) || 0.3 })}
                  />
                  <input
                    type="number"
                    min={256}
                    max={32768}
                    step={256}
                    value={aiProvider.maxOutputTokens}
                    onChange={(e) => updateAIProvider({ maxOutputTokens: Number(e.target.value) || 4096 })}
                  />
                </div>
              </div>
            </div>

            <div className="field">
              <label>Additional Creative Instruction for AI Assembly</label>
              <textarea
                value={aiExtraInstruction}
                onChange={(e) => setAIExtraInstruction(e.target.value)}
                placeholder="e.g. Emphasize tactile rain textures and tighter lens continuity between Segment 1 and Segment 2."
              />
            </div>

            <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
              <button
                className="primary"
                onClick={() => void runAIAssembly()}
                disabled={aiBusy || !compileOutcome.compiled}
              >
                <Bot size={14} /> {aiBusy ? "Assembling..." : `Assemble Prompts for ${target.name}`}
              </button>
              <button onClick={() => setShowAIContext((v) => !v)}>
                <Code2 size={14} /> {showAIContext ? "Hide" : "Inspect"} AI Project Context JSON
              </button>
            </div>

            {showAIContext && compileOutcome.compiled && (
              <pre className="prompt-pre">
                {JSON.stringify(buildAIProjectContext(project, target, compileOutcome.compiled), null, 2)}
              </pre>
            )}
          </div>
        )}

        {workbenchTab === "mcp" && (
          <div>
            <p className="muted" style={{ marginTop: 0 }}>
              Connect external AI agents (Claude Desktop, Cursor, Codex, Antigravity) to Larkspur via the standard{" "}
              <strong>Model Context Protocol (MCP)</strong> so they can inspect the full project IR, edit clips,
              compile for any video target, validate overrides, and export ComfyUI job bundles.
            </p>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
              <span className="badge accent">Resources: project/current, targets, compiled/{"{targetId}"}, skills</span>
              <span className="badge teal">10 Tools: compile, ai_context, upsert_character/clip, apply_overrides, export_bundle</span>
              <span className="badge">Prompt: assemble_video_prompts</span>
            </div>
            {mcpConfig && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <span className="muted">
                    MCP Client Config JSON ({mcpConfig.projectPath ? `bound to ${mcpConfig.projectPath}` : "save project to bind disk file"})
                  </span>
                  <button onClick={() => void copyText("mcp", mcpConfig.configJson)}>
                    {copiedKey === "mcp" ? <Check size={12} /> : <Copy size={12} />} Copy MCP Config
                  </button>
                </div>
                <pre className="prompt-pre">{mcpConfig.configJson}</pre>
              </>
            )}
          </div>
        )}

        {workbenchTab === "bundle" && compileOutcome.bundle && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span className="muted">
                Standardized delivery bundle for <strong>{activeTargetId}</strong> — ComfyUI only needs to parse this JSON + load referenced media.
              </span>
              <button onClick={() => void copyText("bundle", JSON.stringify(compileOutcome.bundle, null, 2))}>
                {copiedKey === "bundle" ? <Check size={12} /> : <Copy size={12} />} Copy Bundle JSON
              </button>
            </div>
            <pre className="prompt-pre">{JSON.stringify(compileOutcome.bundle, null, 2)}</pre>
          </div>
        )}
      </div>
    </section>
  );
};
