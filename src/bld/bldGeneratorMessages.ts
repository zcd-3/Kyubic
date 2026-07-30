import type {
  BldScrambleFilter,
  BldSettingsV1,
  GeneratedBldScramble,
} from "./bldTypes";

export interface BldGeneratorRequest {
  jobId: number;
  filter: BldScrambleFilter;
  settings: BldSettingsV1;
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
