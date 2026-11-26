import React from "react";
import { Trash2 } from "lucide-react";
import type {
  AudioCategory,
  ClipKind,
  ContinuityMode,
  ReferenceRole,
  SpeechMode,
  StylePriority,
} from "@larkspur/ir";
import { useProjectStore } from "../store/useProjectStore";
import { LOCALE_DICTIONARIES, useI18n, type TranslationKey } from "../i18n/useI18nStore";

export const InspectorPanel: React.FC = () => {
  const { t } = useI18n();
  const {
    project,
    selection,
    activeTargetId,
    mutateProject,
    updateClip,
    deleteClip,
    updateTargetSetting,
    getActiveTarget,
  } = useProjectStore();

  const target = getActiveTarget();
  const imageAssets = project.assets.filter((a) => a.kind === "image");
  const mediaRefAssets = project.assets.filter((a) => a.kind === "video" || a.kind === "audio");

  const localizedFieldLabel = (key: string, fallback: string): string => {
    const candidate = `targetField.${key}` as TranslationKey;
    return candidate in LOCALE_DICTIONARIES["zh-CN"] ? t(candidate) : fallback;
  };

  const renderTargetInspector = () => {
    const currentSettings = {
      ...target.defaultSettings,
      ...(project.targetSettings[activeTargetId] ?? {}),
    };
    return (
      <div>
        <div className="section-title">
          <span>{t("insp.targetSettings")}</span>
          <span className="badge accent">{target.id}</span>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          {target.description}
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 12 }}>
          <span className="badge">{t("insp.fpsLabel", { fps: target.capabilities.fpsOptions.join("/") })}</span>
          <span className="badge">{t("insp.stepLabel", { step: target.capabilities.resolutionStep })}</span>
          <span className="badge">
            {t("insp.contextLock", {
              val: target.capabilities.supportsContextLock ? t("insp.yes") : t("insp.no"),
            })}
          </span>
        </div>

        {target.settingsSchema.map((field) => {
          const val = currentSettings[field.key];
          return (
            <div key={field.key} className="field">
              <label>{localizedFieldLabel(field.key, field.label)}</label>
              {field.type === "select" && (
                <select
                  value={String(val ?? "")}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    const isNumericSelect = field.key === "fps";
                    updateTargetSetting(field.key, isNumericSelect && Number.isFinite(num) ? num : e.target.value);
                  }}
                >
                  {field.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}
              {field.type === "number" && (
                <input
                  type="number"
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  value={Number(val ?? 0)}
                  onChange={(e) => updateTargetSetting(field.key, Number(e.target.value))}
                />
              )}
              {field.type === "boolean" && (
                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) => updateTargetSetting(field.key, e.target.checked)}
                  />
                  <span className="muted">{field.description || t("insp.enabled")}</span>
                </label>
              )}
              {field.type === "text" && (
                <textarea
                  value={String(val ?? "")}
                  placeholder={field.placeholder}
                  onChange={(e) => updateTargetSetting(field.key, e.target.value)}
                />
              )}
              {field.type === "asset" && (
                <select
                  value={String(val ?? "")}
                  onChange={(e) => updateTargetSetting(field.key, e.target.value)}
                >
                  <option value="">{t("insp.none")}</option>
                  {project.assets
                    .filter((a) => a.kind === field.assetKind)
                    .map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.name} ({asset.path})
                      </option>
                    ))}
                </select>
              )}
              {field.description && field.type !== "boolean" && (
                <div className="muted" style={{ marginTop: 3, fontSize: 11 }}>
                  {field.description}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderCharacterInspector = (charId: string) => {
    const char = project.characters.find((c) => c.id === charId);
    if (!char) return renderTargetInspector();
    return (
      <div>
        <div className="section-title">
          <span>{t("insp.charCard")}</span>
          <span className="badge accent">{`{${char.actorId}}`}</span>
        </div>
        <div className="field-row">
          <div className="field">
            <label>{t("insp.displayName")}</label>
            <input
              type="text"
              value={char.card.name}
              onChange={(e) =>
                mutateProject((d) => {
                  const targetChar = d.characters.find((c) => c.id === charId);
                  if (!targetChar) return;
                  targetChar.card.name = e.target.value;
                  const track = d.tracks.find((tr) => tr.type === "actor" && tr.ownerId === charId);
                  if (track) track.name = `${e.target.value || t("lib.unnamed")} (${targetChar.actorId})`;
                }, false)
              }
            />
          </div>
          <div className="field">
            <label>{t("insp.actorMacro")}</label>
            <input
              type="text"
              value={char.actorId}
              onChange={(e) =>
                mutateProject((d) => {
                  const targetChar = d.characters.find((c) => c.id === charId);
                  if (targetChar) targetChar.actorId = e.target.value.trim();
                })
              }
            />
          </div>
        </div>
        <div className="field">
          <label>{t("insp.refImageAsset")}</label>
          <select
            value={char.referenceAssetId ?? ""}
            onChange={(e) =>
              mutateProject((d) => {
                const targetChar = d.characters.find((c) => c.id === charId);
                if (targetChar) targetChar.referenceAssetId = e.target.value || null;
              })
            }
          >
            <option value="">{t("insp.none")}</option>
            {imageAssets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>{t("insp.fixedAppearance")}</label>
          <textarea
            value={char.card.description}
            onChange={(e) =>
              mutateProject((d) => {
                const targetChar = d.characters.find((c) => c.id === charId);
                if (targetChar) targetChar.card.description = e.target.value;
              }, false)
            }
          />
        </div>
        <div className="field">
          <label>{t("insp.preservation")}</label>
          <input
            type="text"
            value={char.card.preservation}
            onChange={(e) =>
              mutateProject((d) => {
                const targetChar = d.characters.find((c) => c.id === charId);
                if (targetChar) targetChar.card.preservation = e.target.value;
              }, false)
            }
          />
        </div>
        <div className="section-title">
          <span>{t("insp.idleStateTitle")}</span>
        </div>
        <div className="field-row">
          <div className="field">
            <label>{t("insp.defaultPos")}</label>
            <input
              type="text"
              value={char.card.defaultPosition}
              onChange={(e) =>
                mutateProject((d) => {
                  const targetChar = d.characters.find((c) => c.id === charId);
                  if (targetChar) targetChar.card.defaultPosition = e.target.value;
                }, false)
              }
            />
          </div>
          <div className="field">
            <label>{t("insp.defaultPose")}</label>
            <input
              type="text"
              value={char.card.defaultPose}
              onChange={(e) =>
                mutateProject((d) => {
                  const targetChar = d.characters.find((c) => c.id === charId);
                  if (targetChar) targetChar.card.defaultPose = e.target.value;
                }, false)
              }
            />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label>{t("insp.defaultEmotion")}</label>
            <input
              type="text"
              value={char.card.defaultEmotion}
              onChange={(e) =>
                mutateProject((d) => {
                  const targetChar = d.characters.find((c) => c.id === charId);
                  if (targetChar) targetChar.card.defaultEmotion = e.target.value;
                }, false)
              }
            />
          </div>
          <div className="field">
            <label>{t("insp.stylePriority")}</label>
            <select
              value={char.card.stylePriority}
              onChange={(e) =>
                mutateProject((d) => {
                  const targetChar = d.characters.find((c) => c.id === charId);
                  if (targetChar) targetChar.card.stylePriority = e.target.value as StylePriority;
                })
              }
            >
              <option value="global">{t("insp.priorityGlobal")}</option>
              <option value="character">{t("insp.priorityChar")}</option>
            </select>
          </div>
        </div>
      </div>
    );
  };

  const renderStyleInspector = () => (
    <div>
      <div className="section-title">
        <span>{t("insp.globalStyleTitle")}</span>
      </div>
      <div className="field">
        <label>{t("insp.styleRefImage")}</label>
        <select
          value={project.style.referenceAssetId ?? ""}
          onChange={(e) =>
            mutateProject((d) => {
              d.style.referenceAssetId = e.target.value || null;
            })
          }
        >
          <option value="">{t("insp.none")}</option>
          {imageAssets.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      {(
        [
          ["style", t("insp.styleVisual")],
          ["rendering", t("insp.styleRendering")],
          ["colorPalette", t("insp.stylePalette")],
          ["texture", t("insp.styleTexture")],
        ] as const
      ).map(([key, label]) => (
        <div key={key} className="field">
          <label>{label}</label>
          <textarea
            value={project.style[key]}
            onChange={(e) =>
              mutateProject((d) => {
                d.style[key] = e.target.value;
              }, false)
            }
          />
        </div>
      ))}
    </div>
  );

  const renderEnvironmentInspector = () => (
    <div>
      <div className="section-title">
        <span>{t("insp.envTitle")}</span>
      </div>
      <div className="field">
        <label>{t("insp.envName")}</label>
        <input
          type="text"
          value={project.environment.card.name}
          onChange={(e) =>
            mutateProject((d) => {
              d.environment.card.name = e.target.value;
            }, false)
          }
        />
      </div>
      <div className="field">
        <label>{t("insp.envRefImage")}</label>
        <select
          value={project.environment.referenceAssetId ?? ""}
          onChange={(e) =>
            mutateProject((d) => {
              d.environment.referenceAssetId = e.target.value || null;
            })
          }
        >
          <option value="">{t("insp.none")}</option>
          {imageAssets.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>{t("insp.envLocation")}</label>
        <textarea
          value={project.environment.card.location}
          onChange={(e) =>
            mutateProject((d) => {
              d.environment.card.location = e.target.value;
            }, false)
          }
        />
      </div>
      <div className="field">
        <label>{t("insp.envWeather")}</label>
        <input
          type="text"
          value={project.environment.instance.timeWeatherOverride || project.environment.card.defaultTimeWeather}
          onChange={(e) =>
            mutateProject((d) => {
              d.environment.instance.timeWeatherOverride = e.target.value;
            }, false)
          }
        />
      </div>
      <div className="field">
        <label>{t("insp.envBackground")}</label>
        <textarea
          value={project.environment.card.defaultBackground}
          onChange={(e) =>
            mutateProject((d) => {
              d.environment.card.defaultBackground = e.target.value;
            }, false)
          }
        />
      </div>
      <div className="field">
        <label>{t("insp.envAtmosphere")}</label>
        <input
          type="text"
          value={project.environment.instance.atmosphereOverride || project.environment.card.defaultAtmosphere}
          onChange={(e) =>
            mutateProject((d) => {
              d.environment.instance.atmosphereOverride = e.target.value;
            }, false)
          }
        />
      </div>
    </div>
  );

  const renderAssetInspector = (assetId: string) => {
    const asset = project.assets.find((a) => a.id === assetId);
    if (!asset) return renderTargetInspector();
    return (
      <div>
        <div className="section-title">
          <span>{t("insp.assetTitle")}</span>
          <span className="badge">{asset.kind}</span>
        </div>
        <div className="field">
          <label>{t("insp.assetName")}</label>
          <input
            type="text"
            value={asset.name}
            onChange={(e) =>
              mutateProject((d) => {
                const a = d.assets.find((item) => item.id === assetId);
                if (a) a.name = e.target.value;
              }, false)
            }
          />
        </div>
        <div className="field">
          <label>{t("insp.assetPath")}</label>
          <input
            type="text"
            value={asset.path}
            onChange={(e) =>
              mutateProject((d) => {
                const a = d.assets.find((item) => item.id === assetId);
                if (a) a.path = e.target.value;
              }, false)
            }
          />
        </div>
        <div className="field">
          <label>{t("insp.assetNotes")}</label>
          <textarea
            value={asset.notes ?? ""}
            onChange={(e) =>
              mutateProject((d) => {
                const a = d.assets.find((item) => item.id === assetId);
                if (a) a.notes = e.target.value;
              }, false)
            }
          />
        </div>
      </div>
    );
  };

  const renderClipInspector = (trackId: string, clipId: string) => {
    const track = project.tracks.find((tr) => tr.id === trackId);
    const clip = track?.clips.find((c) => c.id === clipId);
    if (!track || !clip) return renderTargetInspector();

    return (
      <div>
        <div className="section-title">
          <span>{t("insp.clipTitle", { track: track.name })}</span>
          <button className="danger" onClick={() => deleteClip(trackId, clipId)}>
            <Trash2 size={12} /> {t("insp.delete")}
          </button>
        </div>

        <div className="field-row">
          <div className="field">
            <label>{t("insp.startSec")}</label>
            <input
              type="number"
              min={0}
              max={project.project.durationSeconds}
              step={0.1}
              value={clip.startTime}
              onChange={(e) => updateClip(trackId, clipId, { startTime: Math.max(0, Number(e.target.value) || 0) })}
            />
          </div>
          <div className="field">
            <label>{t("insp.endSec")}</label>
            <input
              type="number"
              min={0.1}
              max={project.project.durationSeconds}
              step={0.1}
              value={clip.endTime}
              onChange={(e) =>
                updateClip(trackId, clipId, {
                  endTime: Math.min(project.project.durationSeconds, Number(e.target.value) || 0.5),
                })
              }
            />
          </div>
        </div>

        {track.type === "actor" && (
          <div className="field-row">
            <div className="field">
              <label>{t("insp.actionKind")}</label>
              <select
                value={clip.kind}
                onChange={(e) => {
                  const nextKind = e.target.value as ClipKind;
                  updateClip(trackId, clipId, {
                    kind: nextKind,
                    speech:
                      nextKind === "speech"
                        ? clip.speech ?? {
                            language: "Chinese",
                            variant: "",
                            accent: "",
                            pronunciation: "",
                            delivery: "",
                            speechType: "on-screen",
                          }
                        : null,
                  });
                }}
              >
                <option value="body">{t("insp.kindBody")}</option>
                <option value="expression">{t("insp.kindExpression")}</option>
                <option value="gaze">{t("insp.kindGaze")}</option>
                <option value="speech">{t("insp.kindSpeech")}</option>
              </select>
            </div>
            <div className="field">
              <label>{t("insp.continuity")}</label>
              <select
                value={clip.continuityMode ?? "full"}
                onChange={(e) => updateClip(trackId, clipId, { continuityMode: e.target.value as ContinuityMode })}
              >
                <option value="full">{t("insp.contFull")}</option>
                <option value="audio">{t("insp.contAudio")}</option>
                <option value="off">{t("insp.contOff")}</option>
              </select>
            </div>
          </div>
        )}

        {track.type === "actor" && (
          <div className="field">
            <label>{t("insp.targetActor")}</label>
            <select
              value={clip.targetActorId ?? ""}
              onChange={(e) => updateClip(trackId, clipId, { targetActorId: e.target.value || null })}
            >
              <option value="">{t("insp.none")}</option>
              {project.characters
                .filter((c) => c.id !== track.ownerId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.card.name} ({c.actorId})
                  </option>
                ))}
            </select>
          </div>
        )}

        {clip.kind === "audio" && (
          <div className="field">
            <label>{t("insp.audioType")}</label>
            <select
              value={clip.audioType ?? "ambient"}
              onChange={(e) => updateClip(trackId, clipId, { audioType: e.target.value as AudioCategory })}
            >
              <option value="ambient">{t("insp.audioAmbient")}</option>
              <option value="sfx">{t("insp.audioSfx")}</option>
              <option value="music">{t("insp.audioMusic")}</option>
              <option value="dialogue">{t("insp.audioDialogue")}</option>
            </select>
          </div>
        )}

        <div className="field">
          <label>{clip.kind === "speech" ? t("insp.spokenLine") : t("insp.directorInstruction")}</label>
          <textarea
            value={clip.content}
            onChange={(e) => updateClip(trackId, clipId, { content: e.target.value }, false)}
          />
        </div>

        {clip.kind === "speech" && clip.speech && (
          <>
            <div className="field-row">
              <div className="field">
                <label>{t("insp.speechLang")}</label>
                <input
                  type="text"
                  value={clip.speech.language}
                  onChange={(e) =>
                    updateClip(trackId, clipId, { speech: { ...clip.speech!, language: e.target.value } }, false)
                  }
                />
              </div>
              <div className="field">
                <label>{t("insp.speechMode")}</label>
                <select
                  value={clip.speech.speechType}
                  onChange={(e) =>
                    updateClip(trackId, clipId, {
                      speech: { ...clip.speech!, speechType: e.target.value as SpeechMode },
                    })
                  }
                >
                  <option value="on-screen">{t("insp.speechOnScreen")}</option>
                  <option value="off-screen voiceover">{t("insp.speechVoiceover")}</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label>{t("insp.speechDelivery")}</label>
              <input
                type="text"
                value={clip.speech.delivery}
                onChange={(e) =>
                  updateClip(trackId, clipId, { speech: { ...clip.speech!, delivery: e.target.value } }, false)
                }
              />
            </div>
          </>
        )}

        <div className="field">
          <label>{t("insp.quality")}</label>
          <input
            type="text"
            value={clip.quality}
            onChange={(e) => updateClip(trackId, clipId, { quality: e.target.value }, false)}
          />
        </div>

        <div className="field">
          <label>{t("insp.result")}</label>
          <input
            type="text"
            value={clip.result}
            onChange={(e) => updateClip(trackId, clipId, { result: e.target.value }, false)}
          />
        </div>

        <div className="section-title">
          <span>{t("insp.semanticMediaTitle")}</span>
        </div>
        <div className="field">
          <label>{t("insp.refMediaAsset")}</label>
          <select
            value={clip.reference?.assetId ?? ""}
            onChange={(e) => {
              const assetId = e.target.value;
              if (!assetId) {
                updateClip(trackId, clipId, { reference: null });
                return;
              }
              const defaultRole: ReferenceRole =
                track.type === "actor" ? "motion" : (track.type as ReferenceRole);
              updateClip(trackId, clipId, {
                reference: {
                  assetId,
                  role: clip.reference?.role ?? defaultRole,
                  resizeToTarget: true,
                },
              });
            }}
          >
            <option value="">{t("insp.none")}</option>
            {mediaRefAssets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.kind})
              </option>
            ))}
          </select>
        </div>
      </div>
    );
  };

  return (
    <div className="scroll-area">
      {selection.kind === "target" && renderTargetInspector()}
      {selection.kind === "character" && renderCharacterInspector(selection.id)}
      {selection.kind === "style" && renderStyleInspector()}
      {selection.kind === "environment" && renderEnvironmentInspector()}
      {selection.kind === "asset" && renderAssetInspector(selection.id)}
      {selection.kind === "clip" && renderClipInspector(selection.trackId, selection.clipId)}
    </div>
  );
};
