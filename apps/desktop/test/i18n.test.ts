import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCALE,
  enUS,
  LOCALE_CATALOG,
  translate,
  zhCN,
  type TranslationKey,
} from "../src/i18n/locales";

describe("Desktop i18n localization", () => {
  it("defaults to zh-CN and provides complete key parity between zh-CN and en-US", () => {
    expect(DEFAULT_LOCALE).toBe("zh-CN");
    const zhKeys = Object.keys(zhCN).sort();
    const enKeys = Object.keys(enUS).sort();
    expect(zhKeys).toEqual(enKeys);
    expect(zhKeys.length).toBeGreaterThan(100);
  });

  it("interpolates parameters accurately in zh-CN and en-US", () => {
    expect(translate("zh-CN", "app.targetPrefix", { name: "MiniMax H3" })).toBe("目标模型：MiniMax H3");
    expect(translate("en-US", "app.targetPrefix", { name: "MiniMax H3" })).toBe("Target: MiniMax H3");
    expect(translate("zh-CN", "out.segment", { index: 2 })).toBe("片段 2");
    expect(translate("en-US", "out.segment", { index: 2 })).toBe("Segment 2");
  });

  it("registers multilingual placeholder locales with safe fallback chain", () => {
    const placeholders = LOCALE_CATALOG.filter((item) => item.status === "placeholder");
    expect(placeholders.map((p) => p.id)).toEqual(["ja-JP", "ko-KR"]);

    // Translated key uses placeholder override
    expect(translate("ja-JP", "app.panels")).toBe("パネル");
    expect(translate("ko-KR", "app.panels")).toBe("패널");

    // Untranslated key falls back cleanly to configured fallback (en-US) without leaking raw key
    const fallbackKey: TranslationKey = "insp.targetSettings";
    expect(translate("ja-JP", fallbackKey)).toBe(enUS[fallbackKey]);
    expect(translate("ko-KR", fallbackKey)).toBe(enUS[fallbackKey]);
  });
});
