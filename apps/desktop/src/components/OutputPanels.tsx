import React, { useEffect, useState } from "react";
import { Bot, Check, Code2, Copy, RefreshCw, RotateCcw } from "lucide-react";
import { buildAIProjectContext, type AIProviderStyle } from "@larkspur/ai";
import { useProjectStore } from "../store/useProjectStore";
import { useLayoutStore } from "../layout/useLayoutStore";
import { useI18n } from "../i18n/useI18nStore";
import type { McpConfigPayload } from "../env";

function useCopyHelper() {
  const { t } = useI18n();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const setStatusMessage = useProjectStore((s) => s.setStatusMessage);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setStatusMessage(t("status.copied"));
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      setStatusMessage(t("status.copyFailed"));
    }
  };
  return { copiedKey, copyText };
}

export const CompiledPanel: React.FC = () => {
  const { t } = useI18n();
  const { compileOutcome, setSegmentOverride, clearSegmentOverride } = useProjectStore();
  const { copiedKey, copyText } = useCopyHelper();
  const [editingSegment, setEditingSegment] = useState<number | null>(null);
  const [editBuffer, setEditBuffer] = useState("");

  return (
    <div className="scroll-area">
      {compileOutcome.error && (
        <div className="error-banner">
          <strong>{t("out.validationError")}</strong> {compileOutcome.error}
        </div>
      )}

      {compileOutcome.compiled && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <span className="badge accent">{compileOutcome.compiled.targetName}</span>
              <span className="badge">{t("out.hash", { hash: compileOutcome.compiled.sourceHash.slice(0, 10) })}</span>
              <span className="badge">{t("out.totalFrames", { frames: compileOutcome.compiled.totalVisibleFrames })}</span>
            </div>
            <button onClick={() => void copyText("all", compileOutcome.compiled!.combinedPreviewText)}>
              {copiedKey === "all" ? <Check size={12} /> : <Copy size={12} />} {t("out.copyAll")}
            </button>
          </div>

          {compileOutcome.compiled.segments.map((seg) => {
            const idx = seg.plan.segmentIndex;
            const isEditing = editingSegment === idx;
            return (
              <div key={idx} className="segment-card">
                <div className="segment-card-header">
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <strong>{t("out.segment", { index: idx + 1 })}</strong>
                    <span className="badge">
                      {seg.plan.startSeconds.toFixed(2)}s–{seg.plan.endSeconds.toFixed(2)}s
                    </span>
                    <span className="badge teal">{t("out.visibleFrames", { frames: seg.plan.requestedFrames })}</span>
                    {seg.plan.lockedFrames > 0 && (
                      <span className="badge accent">
                        {t("out.lockedFrames", { frames: seg.plan.lockedFrames, mode: seg.plan.contextMode })}
                      </span>
                    )}
                    <span className="badge">{t("out.genFrames", { frames: seg.plan.generationFrames })}</span>
                    {seg.hasOverride && (
                      <span className="badge amber">
                        {t("out.overrideBadge", { source: seg.overrideSource ?? "manual" })}
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {seg.hasOverride && (
                      <button onClick={() => clearSegmentOverride(idx)} title={t("out.resetNativeTooltip")}>
                        <RotateCcw size={12} /> {t("out.resetNative")}
                      </button>
                    )}
                    {!isEditing ? (
                      <button
                        onClick={() => {
                          setEditingSegment(idx);
                          setEditBuffer(seg.effectivePrompt);
                        }}
                      >
                        {t("out.editOverride")}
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
                          {t("out.apply")}
                        </button>
                        <button onClick={() => setEditingSegment(null)}>{t("out.cancel")}</button>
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
    </div>
  );
};

export const AIStudioPanel: React.FC = () => {
  const { t } = useI18n();
  const {
    project,
    compileOutcome,
    aiProvider,
    aiModels,
    skills,
    selectedSkillId,
    aiExtraInstruction,
    aiBusy,
    aiError,
    updateAIProvider,
    setSelectedSkillId,
    setAIExtraInstruction,
    fetchAIModels,
    runAIAssembly,
    getActiveTarget,
  } = useProjectStore();
  const focusOrOpenPanel = useLayoutStore((s) => s.focusOrOpenPanel);
  const [showAIContext, setShowAIContext] = useState(false);

  const target = getActiveTarget();

  const handleAssemble = async () => {
    await runAIAssembly();
    if (!useProjectStore.getState().aiError) {
      focusOrOpenPanel("compiled");
    }
  };

  return (
    <div className="scroll-area">
      {aiError && <div className="error-banner">{aiError}</div>}
      <div className="field-row">
        <div className="field">
          <label>{t("ai.providerStyle")}</label>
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
          <label>{t("ai.baseUrl")}</label>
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
          <label>{t("ai.apiKey")}</label>
          <input
            type="password"
            value={aiProvider.apiKey}
            onChange={(e) => updateAIProvider({ apiKey: e.target.value })}
            placeholder="sk-..."
          />
        </div>
        <div className="field">
          <label>{t("ai.model")}</label>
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
            <button onClick={() => void fetchAIModels()} disabled={aiBusy} title={t("ai.fetchModels")}>
              <RefreshCw size={12} />
            </button>
          </div>
        </div>
      </div>

      <div className="field-row">
        <div className="field">
          <label>{t("ai.skill")}</label>
          <select value={selectedSkillId} onChange={(e) => setSelectedSkillId(e.target.value)}>
            {skills.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.source})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>{t("ai.tempTokens")}</label>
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
        <label>{t("ai.extraInstruction")}</label>
        <textarea
          value={aiExtraInstruction}
          onChange={(e) => setAIExtraInstruction(e.target.value)}
          placeholder={t("ai.extraPlaceholder")}
        />
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
        <button
          className="primary"
          onClick={() => void handleAssemble()}
          disabled={aiBusy || !compileOutcome.compiled}
        >
          <Bot size={14} /> {aiBusy ? t("ai.assembling") : t("ai.assembleBtn", { target: target.name })}
        </button>
        <button onClick={() => setShowAIContext((v) => !v)}>
          <Code2 size={14} />{" "}
          {t("ai.contextBtn", { action: showAIContext ? t("ai.hideContext") : t("ai.inspectContext") })}
        </button>
      </div>

      {showAIContext && compileOutcome.compiled && (
        <pre className="prompt-pre">
          {JSON.stringify(buildAIProjectContext(project, target, compileOutcome.compiled), null, 2)}
        </pre>
      )}
    </div>
  );
};

export const McpPanel: React.FC = () => {
  const { t } = useI18n();
  const filePath = useProjectStore((s) => s.filePath);
  const { copiedKey, copyText } = useCopyHelper();
  const [mcpConfig, setMcpConfig] = useState<McpConfigPayload | null>(null);

  useEffect(() => {
    if (window.larkspur) {
      void window.larkspur.getMcpConfig(filePath).then(setMcpConfig);
    } else {
      const args = filePath ? ["packages/mcp/dist/cli.js", "--project", filePath] : ["packages/mcp/dist/cli.js"];
      setMcpConfig({
        cliPath: "packages/mcp/dist/cli.js",
        cliExists: true,
        projectPath: filePath,
        configJson: JSON.stringify({ mcpServers: { larkspur: { command: "node", args } } }, null, 2),
      });
    }
  }, [filePath]);

  return (
    <div className="scroll-area">
      <p className="muted" style={{ marginTop: 0 }}>
        {t("mcp.desc")}
      </p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        <span className="badge accent">{t("mcp.resourcesBadge")}</span>
        <span className="badge teal">{t("mcp.toolsBadge")}</span>
        <span className="badge">{t("mcp.promptBadge")}</span>
      </div>
      {mcpConfig && (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span className="muted">
              {t("mcp.configLabel", {
                binding: mcpConfig.projectPath ? t("mcp.boundTo", { path: mcpConfig.projectPath }) : t("mcp.unbound"),
              })}
            </span>
            <button onClick={() => void copyText("mcp", mcpConfig.configJson)}>
              {copiedKey === "mcp" ? <Check size={12} /> : <Copy size={12} />} {t("mcp.copyConfig")}
            </button>
          </div>
          <pre className="prompt-pre">{mcpConfig.configJson}</pre>
        </>
      )}
    </div>
  );
};

export const BundlePanel: React.FC = () => {
  const { t } = useI18n();
  const { activeTargetId, compileOutcome } = useProjectStore();
  const { copiedKey, copyText } = useCopyHelper();

  return (
    <div className="scroll-area">
      {compileOutcome.error && (
        <div className="error-banner">
          <strong>{t("out.validationError")}</strong> {compileOutcome.error}
        </div>
      )}
      {compileOutcome.bundle && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span className="muted">{t("bundle.desc", { target: activeTargetId })}</span>
            <button onClick={() => void copyText("bundle", JSON.stringify(compileOutcome.bundle, null, 2))}>
              {copiedKey === "bundle" ? <Check size={12} /> : <Copy size={12} />} {t("bundle.copyJson")}
            </button>
          </div>
          <pre className="prompt-pre">{JSON.stringify(compileOutcome.bundle, null, 2)}</pre>
        </div>
      )}
    </div>
  );
};
