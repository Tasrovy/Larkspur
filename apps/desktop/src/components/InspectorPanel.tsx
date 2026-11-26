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

export const InspectorPanel: React.FC = () => {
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

  const renderTargetInspector = () => {
    const currentSettings = {
      ...target.defaultSettings,
      ...(project.targetSettings[activeTargetId] ?? {}),
    };
    return (
      <div>
        <div className="section-title">
          <span>Target Compiler Settings</span>
          <span className="badge accent">{target.id}</span>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          {target.description}
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 12 }}>
          <span className="badge">FPS: {target.capabilities.fpsOptions.join("/")}</span>
          <span className="badge">Step: {target.capabilities.resolutionStep}px</span>
          <span className="badge">
            Context Lock: {target.capabilities.supportsContextLock ? "Yes" : "No"}
          </span>
        </div>

        {target.settingsSchema.map((field) => {
          const val = currentSettings[field.key];
          return (
            <div key={field.key} className="field">
              <label>{field.label}</label>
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
                  <span className="muted">{field.description || "Enabled"}</span>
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
                  <option value="">(None)</option>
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
          <span>Character Card</span>
          <span className="badge accent">{`{${char.actorId}}`}</span>
        </div>
        <div className="field-row">
          <div className="field">
            <label>Display Name</label>
            <input
              type="text"
              value={char.card.name}
              onChange={(e) =>
                mutateProject((d) => {
                  const targetChar = d.characters.find((c) => c.id === charId);
                  if (!targetChar) return;
                  targetChar.card.name = e.target.value;
                  const track = d.tracks.find((t) => t.type === "actor" && t.ownerId === charId);
                  if (track) track.name = `${e.target.value || "Unnamed"} (${targetChar.actorId})`;
                }, false)
              }
            />
          </div>
          <div className="field">
            <label>Actor Macro ID</label>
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
          <label>Reference Image Asset</label>
          <select
            value={char.referenceAssetId ?? ""}
            onChange={(e) =>
              mutateProject((d) => {
                const targetChar = d.characters.find((c) => c.id === charId);
                if (targetChar) targetChar.referenceAssetId = e.target.value || null;
              })
            }
          >
            <option value="">(None)</option>
            {imageAssets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Fixed Appearance Description</label>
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
          <label>Identity Preservation Rule</label>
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
          <span>Idle / Initial State Fallback</span>
        </div>
        <div className="field-row">
          <div className="field">
            <label>Default Position</label>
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
            <label>Default Pose</label>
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
            <label>Default Emotion</label>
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
            <label>Style Priority</label>
            <select
              value={char.card.stylePriority}
              onChange={(e) =>
                mutateProject((d) => {
                  const targetChar = d.characters.find((c) => c.id === charId);
                  if (targetChar) targetChar.card.stylePriority = e.target.value as StylePriority;
                })
              }
            >
              <option value="global">Global Style First</option>
              <option value="character">Character Style First</option>
            </select>
          </div>
        </div>
      </div>
    );
  };

  const renderStyleInspector = () => (
    <div>
      <div className="section-title">
        <span>Global Visual Style</span>
      </div>
      <div className="field">
        <label>Style Reference Image</label>
        <select
          value={project.style.referenceAssetId ?? ""}
          onChange={(e) =>
            mutateProject((d) => {
              d.style.referenceAssetId = e.target.value || null;
            })
          }
        >
          <option value="">(None)</option>
          {imageAssets.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      {(
        [
          ["style", "Visual Style"],
          ["rendering", "Rendering & Motion Feel"],
          ["colorPalette", "Color Palette"],
          ["texture", "Texture & Grain"],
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
        <span>Environment Card & Instance</span>
      </div>
      <div className="field">
        <label>Environment Name</label>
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
        <label>Environment Reference Image</label>
        <select
          value={project.environment.referenceAssetId ?? ""}
          onChange={(e) =>
            mutateProject((d) => {
              d.environment.referenceAssetId = e.target.value || null;
            })
          }
        >
          <option value="">(None)</option>
          {imageAssets.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Location</label>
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
        <label>Time & Weather</label>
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
        <label>Background Details</label>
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
        <label>Atmosphere</label>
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
          <span>Media Asset</span>
          <span className="badge">{asset.kind}</span>
        </div>
        <div className="field">
          <label>Name</label>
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
          <label>Path (Relative or Local Path)</label>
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
          <label>Notes</label>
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
    const track = project.tracks.find((t) => t.id === trackId);
    const clip = track?.clips.find((c) => c.id === clipId);
    if (!track || !clip) return renderTargetInspector();

    return (
      <div>
        <div className="section-title">
          <span>Clip · {track.name}</span>
          <button className="danger" onClick={() => deleteClip(trackId, clipId)}>
            <Trash2 size={12} /> Delete
          </button>
        </div>

        <div className="field-row">
          <div className="field">
            <label>Start (s)</label>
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
            <label>End (s)</label>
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
              <label>Action Kind</label>
              <select
                value={clip.kind}
                onChange={(e) => {
                  const nextKind = e.target.value as ClipKind;
                  updateClip(trackId, clipId, {
                    kind: nextKind,
                    speech:
                      nextKind === "speech"
                        ? clip.speech ?? {
                            language: "English",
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
                <option value="body">body (Primary Action)</option>
                <option value="expression">expression</option>
                <option value="gaze">gaze</option>
                <option value="speech">speech (Dialogue)</option>
              </select>
            </div>
            <div className="field">
              <label>Segment Continuity</label>
              <select
                value={clip.continuityMode ?? "full"}
                onChange={(e) => updateClip(trackId, clipId, { continuityMode: e.target.value as ContinuityMode })}
              >
                <option value="full">full (Lock Video + Audio)</option>
                <option value="audio">audio (Lock Audio Only)</option>
                <option value="off">off (Fresh Cut)</option>
              </select>
            </div>
          </div>
        )}

        {track.type === "actor" && (
          <div className="field">
            <label>Target Actor (Optional)</label>
            <select
              value={clip.targetActorId ?? ""}
              onChange={(e) => updateClip(trackId, clipId, { targetActorId: e.target.value || null })}
            >
              <option value="">(None)</option>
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
            <label>Audio Type</label>
            <select
              value={clip.audioType ?? "ambient"}
              onChange={(e) => updateClip(trackId, clipId, { audioType: e.target.value as AudioCategory })}
            >
              <option value="ambient">ambient (Soundscape)</option>
              <option value="sfx">sfx (Sound Effect)</option>
              <option value="music">music (Non-Diegetic Score)</option>
              <option value="dialogue">dialogue</option>
            </select>
          </div>
        )}

        <div className="field">
          <label>{clip.kind === "speech" ? "Spoken Line" : "Director Instruction (supports {actor_1} macros)"}</label>
          <textarea
            value={clip.content}
            onChange={(e) => updateClip(trackId, clipId, { content: e.target.value }, false)}
          />
        </div>

        {clip.kind === "speech" && clip.speech && (
          <>
            <div className="field-row">
              <div className="field">
                <label>Language</label>
                <input
                  type="text"
                  value={clip.speech.language}
                  onChange={(e) =>
                    updateClip(trackId, clipId, { speech: { ...clip.speech!, language: e.target.value } }, false)
                  }
                />
              </div>
              <div className="field">
                <label>Speech Mode</label>
                <select
                  value={clip.speech.speechType}
                  onChange={(e) =>
                    updateClip(trackId, clipId, {
                      speech: { ...clip.speech!, speechType: e.target.value as SpeechMode },
                    })
                  }
                >
                  <option value="on-screen">on-screen</option>
                  <option value="off-screen voiceover">off-screen voiceover</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label>Delivery / Tone</label>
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
          <label>Quality / Constraint (Optional)</label>
          <input
            type="text"
            value={clip.quality}
            onChange={(e) => updateClip(trackId, clipId, { quality: e.target.value }, false)}
          />
        </div>

        <div className="field">
          <label>Result / End State (Carried into next segment)</label>
          <input
            type="text"
            value={clip.result}
            onChange={(e) => updateClip(trackId, clipId, { result: e.target.value }, false)}
          />
        </div>

        <div className="section-title">
          <span>Semantic Media Reference</span>
        </div>
        <div className="field">
          <label>Reference Video / Audio Asset</label>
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
            <option value="">(None)</option>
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
    <aside className="panel right">
      <div className="tabs">
        <span style={{ fontWeight: 600, padding: "4px 6px" }}>Inspector</span>
      </div>
      <div className="scroll-area">
        {selection.kind === "target" && renderTargetInspector()}
        {selection.kind === "character" && renderCharacterInspector(selection.id)}
        {selection.kind === "style" && renderStyleInspector()}
        {selection.kind === "environment" && renderEnvironmentInspector()}
        {selection.kind === "asset" && renderAssetInspector(selection.id)}
        {selection.kind === "clip" && renderClipInspector(selection.trackId, selection.clipId)}
      </div>
    </aside>
  );
};
