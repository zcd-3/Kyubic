import type {
  BldCodeLengthLimit,
  BldMnemonicPracticeFilter,
  BldScrambleFilter,
  BldSettingsV3,
  GeneratedBldScramble,
} from "./bldTypes";
import type {
  BldRecommendationSnapshot,
  BldTrainingMaterialSnapshot,
} from "./bldRecommendation";

export interface BldGeneratorRequest {
  jobId: number;
  filter: BldScrambleFilter;
  codeLengthLimit: BldCodeLengthLimit;
  mnemonicPractice?: BldMnemonicPracticeFilter;
  settings: BldSettingsV3;
  recommendation: BldRecommendationSnapshot | null;
  training: BldTrainingMaterialSnapshot | null;
}

export type BldGeneratorResponse =
  | {
      jobId: number;
      ok: true;
      result: GeneratedBldScramble;
    }
  | {
      jobId: number;
      ok: false;
      message: string;
    };
