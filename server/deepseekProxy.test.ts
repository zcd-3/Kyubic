import { describe, expect, it } from "vitest";
import { createDeepSeekUserPrompt } from "./deepseekProxy";

describe("DeepSeek fixed comparison prompt", () => {
  it("contains only the structured comparison facts", () => {
    const prompt = createDeepSeekUserPrompt({
      kind: "xcross",
      crossColor: "white",
      slotId: "back-right",
      playerSequence: "D B'",
      playerMoveCount: 2,
      recommendedSequence: "R U R'",
      recommendedMoveCount: 3,
      otherColorMinimums: [
        { color: "yellow", moveCount: 4, sequence: "F R U R'" },
      ],
    });

    expect(prompt).toContain("分析类型：XCross");
    expect(prompt).toContain("玩家底色：白底");
    expect(prompt).toContain("XCross 目标槽位：后右槽");
    expect(prompt).toContain("玩家序列（统一坐标）：D B'");
    expect(prompt).toContain("黄底：4 步，F R U R'");
  });
});
