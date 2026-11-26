import React from "react";
import { Film, Image, Mountain, Music, Palette, Plus, Sliders, Trash2 } from "lucide-react";
import type { MediaKind } from "@larkspur/ir";
import { useProjectStore } from "../store/useProjectStore";
import { useLayoutStore } from "../layout/useLayoutStore";

const TargetSummaryCard: React.FC = () => {
  const { selection, activeTargetId, setSelection, getActiveTarget } = useProjectStore();
  const focusOrOpenPanel = useLayoutStore((s) => s.focusOrOpenPanel);
  const target = getActiveTarget();

  return (
    <div
      className={`list-card ${selection.kind === "target" ? "selected" : ""}`}
      onClick={() => {
        setSelection({ kind: "target" });
        focusOrOpenPanel("inspector");
      }}
    >
      <div className="list-card-header">
        <span style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
          <Sliders size={13} /> {target.name}
        </span>
        <span className="badge accent">{activeTargetId}</span>
      </div>
      <div className="muted" style={{ marginTop: 4 }}>
        {target.capabilities.frameAlignmentDescription}
      </div>
    </div>
  );
};

export const CastPanel: React.FC = () => {
  const { project, selection, setSelection, addCharacter, deleteCharacter } = useProjectStore();
  const focusOrOpenPanel = useLayoutStore((s) => s.focusOrOpenPanel);

  return (
    <div className="scroll-area">
      <TargetSummaryCard />
      <div className="section-title">
        <span>Characters ({project.characters.length})</span>
        <button
          onClick={() => {
            addCharacter();
            focusOrOpenPanel("inspector");
          }}
        >
          <Plus size={12} /> Add
        </button>
      </div>
      {project.characters.map((char) => {
        const isSelected = selection.kind === "character" && selection.id === char.id;
        return (
          <div
            key={char.id}
            className={`list-card ${isSelected ? "selected" : ""}`}
            onClick={() => {
              setSelection({ kind: "character", id: char.id });
              focusOrOpenPanel("inspector");
            }}
          >
            <div className="list-card-header">
              <span style={{ fontWeight: 600 }}>{char.card.name || "Unnamed"}</span>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span className="badge accent">{`{${char.actorId}}`}</span>
                {project.characters.length > 1 && (
                  <button
                    className="ghost danger"
                    style={{ padding: 3 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteCharacter(char.id);
                    }}
                    title="Remove character"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>
            <div className="muted" style={{ marginTop: 4 }}>
              {char.card.description || "No appearance description yet"}
            </div>
            {char.referenceAssetId && (
              <div style={{ marginTop: 6 }}>
                <span className="badge teal">Ref Image Bound</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export const WorldPanel: React.FC = () => {
  const { project, selection, setSelection } = useProjectStore();
  const focusOrOpenPanel = useLayoutStore((s) => s.focusOrOpenPanel);

  return (
    <div className="scroll-area">
      <TargetSummaryCard />
      <div className="section-title">
        <span>Global Style & Environment</span>
      </div>
      <div
        className={`list-card ${selection.kind === "style" ? "selected" : ""}`}
        onClick={() => {
          setSelection({ kind: "style" });
          focusOrOpenPanel("inspector");
        }}
      >
        <div className="list-card-header">
          <span style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
            <Palette size={13} /> Visual Style Card
          </span>
          {project.style.referenceAssetId && <span className="badge teal">Ref</span>}
        </div>
        <div className="muted" style={{ marginTop: 4 }}>
          {project.style.style || "No global visual style set"}
        </div>
      </div>

      <div
        className={`list-card ${selection.kind === "environment" ? "selected" : ""}`}
        onClick={() => {
          setSelection({ kind: "environment" });
          focusOrOpenPanel("inspector");
        }}
      >
        <div className="list-card-header">
          <span style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
            <Mountain size={13} /> {project.environment.card.name || "Environment"}
          </span>
          {project.environment.referenceAssetId && <span className="badge teal">Ref</span>}
        </div>
        <div className="muted" style={{ marginTop: 4 }}>
          {project.environment.instance.locationOverride ||
            project.environment.card.location ||
            "No location specified"}
        </div>
      </div>
    </div>
  );
};

export const AssetsPanel: React.FC = () => {
  const { project, selection, setSelection, addAsset, deleteAsset } = useProjectStore();
  const focusOrOpenPanel = useLayoutStore((s) => s.focusOrOpenPanel);

  const handleAddAsset = async (kind: MediaKind) => {
    if (window.larkspur) {
      const picked = await window.larkspur.pickMedia(kind);
      if (picked) {
        addAsset({ name: picked.name, kind, path: picked.path });
        focusOrOpenPanel("inspector");
      }
      return;
    }
    const ext = kind === "image" ? "png" : kind === "video" ? "mp4" : "wav";
    const idx = project.assets.length + 1;
    addAsset({
      name: `${kind}_${idx}.${ext}`,
      kind,
      path: `assets/${kind}s/${kind}_${idx}.${ext}`,
    });
    focusOrOpenPanel("inspector");
  };

  return (
    <div className="scroll-area">
      <div className="section-title">
        <span>Media Manifest ({project.assets.length})</span>
        <div style={{ display: "flex", gap: 4 }}>
          <button onClick={() => void handleAddAsset("image")} title="Add Image Asset">
            <Image size={12} /> +Img
          </button>
          <button onClick={() => void handleAddAsset("video")} title="Add Video Asset">
            <Film size={12} /> +Vid
          </button>
          <button onClick={() => void handleAddAsset("audio")} title="Add Audio Asset">
            <Music size={12} /> +Aud
          </button>
        </div>
      </div>
      {project.assets.length === 0 && (
        <div className="muted" style={{ padding: 8 }}>
          No media assets declared. Add images, reference videos, or audio files to bind them to cards or clips.
        </div>
      )}
      {project.assets.map((asset) => {
        const isSelected = selection.kind === "asset" && selection.id === asset.id;
        return (
          <div
            key={asset.id}
            className={`list-card ${isSelected ? "selected" : ""}`}
            onClick={() => {
              setSelection({ kind: "asset", id: asset.id });
              focusOrOpenPanel("inspector");
            }}
          >
            <div className="list-card-header">
              <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>
                {asset.name}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span className="badge">{asset.kind}</span>
                <button
                  className="ghost danger"
                  style={{ padding: 3 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteAsset(asset.id);
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
            <div
              className="muted"
              style={{ marginTop: 4, fontFamily: "var(--font-mono)", fontSize: 11, wordBreak: "break-all" }}
            >
              {asset.path}
            </div>
          </div>
        );
      })}
    </div>
  );
};
