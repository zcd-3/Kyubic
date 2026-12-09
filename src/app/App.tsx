import { useEffect, useRef, useState } from "react";
import { createCubeStateTracker } from "../cube/cubeStateTracker";
import { HistorySidebar } from "../history/HistorySidebar";
import { HistoryGroupRepository } from "../history/HistoryGroupRepository";
import { HistorySummaryDialog } from "../history/HistorySummaryDialog";
import {
  createHistoryGroupData,
  parseHistoryGroupData,
} from "../history/historyGroupData";
import { LocalSolveRepository } from "../records/LocalSolveRepository";
import {
  reanalyzeAndSaveBldSolveRecord,
} from "../records/createBldSolveRecord";
import { ReplayPage } from "../replay/ReplayPage";
import { BldScrambleClient } from "../bld/bldScrambleClient";
import { BldLibraryRepository } from "../bld/BldLibraryRepository";
import {
  formulaKey,
  type FormulaEntryV1,
  type MnemonicEntryV2,
} from "../bld/bldLibraryTypes";
import type {
  BldKnowledgeIssue,
  BldKnowledgeCardV1,
} from "../bld/bldMemory";
import {
  createBldRecommendationSnapshot,
  DEFAULT_BLD_ADAPTIVE_FORMULA_WEIGHT,
} from "../bld/bldRecommendation";
import {
  DEFAULT_APP_SETTINGS,
  type AppSettingsV8,
} from "../settings/appSettings";
import { AppSettingsRepository } from "../settings/appSettingsRepository";
import {
  createSolveSessionController,
  type SolveSessionController,
} from "../session/solveSessionController";
import { SolvePage } from "../solve/SolvePage";
import { canConfigureSession } from "../session/SolveSession";
import {
  FormulaLibraryDialog,
  type FormulaLibraryPrefill,
} from "../solve/FormulaLibraryDialog";
import { MnemonicLibraryDialog } from "../solve/MnemonicLibraryDialog";
import {
  SolvePreferenceRepository,
  type SolvePreferencesV3,
} from "../solve/SolvePreferenceRepository";
import {
  isBldSolveRecord,
  type SolveGroup,
  type SolveMethod,
  type SolveRecord,
} from "../types/records";
import type { SessionStatus } from "../types/session";
import { getSolveGroup } from "../records/solveResult";
import { PwaStatus } from "../PwaStatus";
import {
  BldRecentTrainingContextRepository,
  createLocalDataBackup,
  type LocalDataBackupV2,
  parseLocalDataBackup,
  restoreLocalDataBackup,
} from "../backup/localDataBackup";
import { datedJsonFilename, downloadJson } from "../bld/bldLibraryJson";

function mergeRecords(
  current: SolveRecord[],
  incoming: SolveRecord[],
): SolveRecord[] {
  const records = new Map<string, SolveRecord>();
  for (const record of [...current, ...incoming]) {
    records.set(record.id, record);
  }
  return [...records.values()].sort(
    (left, right) =>
      Date.parse(right.completedAt) - Date.parse(left.completedAt),
  );
}

function recentBldTrainingCardIds(
  records: readonly SolveRecord[],
): string[][] {
  return records
    .filter(isBldSolveRecord)
    .slice(0, 5)
    .map((record) => record.bld.trainingCards?.map((card) => card.id) ?? []);
}

export function App(): React.JSX.Element {
  useEffect(() => {
    try { globalThis.localStorage?.removeItem("kyubic.webdav.v1"); } catch {
      // Legacy cleanup must not prevent startup when storage is denied.
    }
  }, []);
  const bldLibraryRepositoryRef = useRef<BldLibraryRepository | null>(null);
  if (!bldLibraryRepositoryRef.current) {
    bldLibraryRepositoryRef.current = new BldLibraryRepository();
  }
  const [formulaEntries, setFormulaEntries] = useState<FormulaEntryV1[]>([]);
  const [mnemonicEntries, setMnemonicEntries] = useState<MnemonicEntryV2[]>([]);
  const [knowledgeCards, setKnowledgeCards] =
    useState<BldKnowledgeCardV1[]>([]);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [libraryDialog, setLibraryDialog] = useState<
    | { kind: "formula"; prefill?: FormulaLibraryPrefill }
    | {
        kind: "mnemonic";
        prefill?: string;
        initialView?: "manage" | "browse";
      }
    | null
  >(null);
  const settingsRepositoryRef = useRef<AppSettingsRepository | null>(null);
  if (!settingsRepositoryRef.current) {
    settingsRepositoryRef.current = new AppSettingsRepository();
  }
  const [settings, setSettings] = useState<AppSettingsV8>(() =>
    settingsRepositoryRef.current?.load() ??
    structuredClone(DEFAULT_APP_SETTINGS),
  );
  const solvePreferenceRepositoryRef =
    useRef<SolvePreferenceRepository | null>(null);
  if (!solvePreferenceRepositoryRef.current) {
    solvePreferenceRepositoryRef.current =
      new SolvePreferenceRepository();
  }
  const [solvePreferences, setSolvePreferences] =
    useState<SolvePreferencesV3>(() =>
      solvePreferenceRepositoryRef.current?.load(
        settingsRepositoryRef.current?.loadLegacyBldRecommendationMode() ??
          "random",
      ) ?? {
        version: 3,
        method: "cfop",
        inputMode: "keyboard",
        bldFilter: "none",
        bldCodeLengthLimit: 13,
        bldRecommendationMode: "random",
      },
    );
  const [records, setRecords] = useState<SolveRecord[]>([]);
  const recentContextRepositoryRef =
    useRef<BldRecentTrainingContextRepository | null>(null);
  if (!recentContextRepositoryRef.current) {
    recentContextRepositoryRef.current =
      new BldRecentTrainingContextRepository();
  }
  const initialRecentContextRef = useRef<string[][] | null>(
    recentContextRepositoryRef.current.load(),
  );
  const recentContextRef = useRef<string[][] | null>(
    initialRecentContextRef.current,
  );
  const [recentBldContext, setRecentBldContext] = useState<string[][]>(
    initialRecentContextRef.current ?? [],
  );
  const [selectedRecord, setSelectedRecord] =
    useState<SolveRecord | null>(null);
  const [latestFeedbackRecordId, setLatestFeedbackRecordId] =
    useState<string | null>(null);
  const [knowledgeIssues, setKnowledgeIssues] =
    useState<BldKnowledgeIssue[]>([]);
  const feedbackSaveRef = useRef<{
    id: string;
    promise: Promise<void>;
  } | null>(null);
  const closeReplayRef = useRef<() => void>(() => {});
  const [pendingSaves, setPendingSaves] = useState<SolveRecord[]>([]);
  const unsavedRecordsRef = useRef(new Map<string, SolveRecord>());
  const [retryingSaves, setRetryingSaves] = useState(false);
  const retryingSavesRef = useRef(false);
  const [autoReplayPending, setAutoReplayPending] = useState(false);
  const [sessionStatus, setSessionStatus] =
    useState<SessionStatus>("ready");
  const [sessionMethod, setSessionMethod] =
    useState<SolveMethod>("cfop");
  const [dialogsAvailable, setDialogsAvailable] = useState(false);
  const historyGroupRepositoryRef =
    useRef<HistoryGroupRepository | null>(null);
  if (!historyGroupRepositoryRef.current) {
    historyGroupRepositoryRef.current = new HistoryGroupRepository();
  }
  const [historyGroup, setHistoryGroup] =
    useState<SolveGroup>(() =>
      historyGroupRepositoryRef.current?.load() ?? 1,
    );
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historySummaryOpen, setHistorySummaryOpen] = useState(false);
  const [reanalyzingRecordId, setReanalyzingRecordId] =
    useState<string | null>(null);
  const [reanalysisMessage, setReanalysisMessage] =
    useState<string | null>(null);
  const [controller, setController] =
    useState<SolveSessionController | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const repositoryRef = useRef<LocalSolveRepository | null>(null);

  const storeRecentBldContext = (
    context: readonly (readonly string[])[],
  ): string[][] => {
    let saved = context.map((ids) => [...ids]);
    try {
      saved = recentContextRepositoryRef.current!.save(context);
    } catch {
      // Keep solving usable when localStorage is unavailable.
    }
    recentContextRef.current = saved;
    setRecentBldContext(saved);
    return saved;
  };

  const rememberBldRecord = (record: SolveRecord): void => {
    if (!isBldSolveRecord(record)) {
      return;
    }
    storeRecentBldContext([
      record.bld.trainingCards?.map((card) => card.id) ?? [],
      ...(recentContextRef.current ?? []),
    ].slice(0, 5));
  };

  useEffect(() => {
    let active = true;
    const repository = bldLibraryRepositoryRef.current!;
    void Promise.all([
      repository.listFormulas(),
      repository.listMnemonics(),
      repository.listKnowledgeCards(),
    ]).then(([formulas, mnemonics, cards]) => {
      if (active) {
        setFormulaEntries(formulas);
        setMnemonicEntries(mnemonics);
        setKnowledgeCards(cards);
        setLibraryError(null);
      }
    }).catch((error: unknown) => {
      if (active) {
        setLibraryError(
          error instanceof Error ? error.message : "无法读取 BLD 资料库",
        );
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    controller?.setBldRecommendation(
      createBldRecommendationSnapshot(
        solvePreferences.bldRecommendationMode,
        formulaEntries,
        mnemonicEntries,
        knowledgeCards,
        recentBldContext,
        Date.now(),
        solvePreferences.bldAdaptiveFormulaWeight ??
          DEFAULT_BLD_ADAPTIVE_FORMULA_WEIGHT,
      ),
    );
  }, [
    controller,
    formulaEntries,
    knowledgeCards,
    mnemonicEntries,
    recentBldContext,
    solvePreferences.bldAdaptiveFormulaWeight,
    solvePreferences.bldRecommendationMode,
  ]);

  useEffect(() => {
    let active = true;
    let currentStatus: SessionStatus = "ready";
    let createdController: SolveSessionController | null = null;
    let unsubscribeSession: (() => void) | null = null;
    const repository = new LocalSolveRepository();
    repositoryRef.current = repository;

    void repository
      .list()
      .then((savedRecords) => {
        if (active) {
          if (recentContextRef.current === null) {
            storeRecentBldContext(recentBldTrainingCardIds(savedRecords));
          }
          setRecords((current) =>
            mergeRecords(current, savedRecords),
          );
          setHistoryLoading(false);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setHistoryLoading(false);
          setHistoryError(
            error instanceof Error
              ? error.message
              : "无法读取历史记录",
          );
        }
      });

    void createCubeStateTracker()
      .then((tracker) => {
        if (!active) {
          return;
        }
        const scrambleClient = new BldScrambleClient();
        createdController = createSolveSessionController(
          tracker,
          repository,
          {
            onRecordCreated(record) {
              if (active) {
                unsavedRecordsRef.current.set(record.id, record);
                setAutoReplayPending(true);
                if (isBldSolveRecord(record)) {
                  setLatestFeedbackRecordId(record.id);
                  setKnowledgeIssues([]);
                }
              }
            },
            onRecordSaved(record) {
              if (!active) {
                return;
              }
              setAutoReplayPending(false);
              unsavedRecordsRef.current.delete(record.id);
              setPendingSaves((current) => current.filter((item) => item.id !== record.id));
              setHistoryError(null);
              setRecords((current) => mergeRecords(current, [record]));
              rememberBldRecord(record);
              if (
                currentStatus === "ready" ||
                currentStatus === "correcting"
              ) {
                setSelectedRecord(record);
              }
            },
            onRecordSaveFailed(record, error) {
              if (!active) {
                return;
              }
              setAutoReplayPending(false);
              setPendingSaves((current) => mergeRecords(current, [record]));
              setHistoryError(error.message);
            },
            onBldCodeLengthLimitReset() {
              if (!active) {
                return;
              }
              setSolvePreferences((current) =>
                solvePreferenceRepositoryRef.current?.save({
                  ...current,
                  version: 3,
                  bldCodeLengthLimit: 13,
                }) ?? { ...current, bldCodeLengthLimit: 13 },
              );
            },
          },
          {
            generate: async () =>
              (await scrambleClient.generate("none", settings.methods.bld))
                .scramble,
          },
          {
            cfopCrossColors: settings.methods.cfop.crossColors,
            bldSettings: settings.methods.bld,
            bldScrambleGenerator: scrambleClient,
            recordGroup: historyGroup,
            manualTimerEnabled: settings.manualTimer.enabled,
            initialMethod: solvePreferences.method,
            initialInputMode: solvePreferences.inputMode,
            initialBldFilter: solvePreferences.bldFilter,
            initialBldMnemonicPractice: solvePreferences.bldMnemonicPractice,
            initialBldCodeLengthLimit:
              solvePreferences.bldCodeLengthLimit,
            initialBldRecommendation: createBldRecommendationSnapshot(
              solvePreferences.bldRecommendationMode,
              formulaEntries,
              mnemonicEntries,
              knowledgeCards,
              recentBldTrainingCardIds(records),
              Date.now(),
              solvePreferences.bldAdaptiveFormulaWeight ??
                DEFAULT_BLD_ADAPTIVE_FORMULA_WEIGHT,
            ),
          },
        );
        unsubscribeSession = createdController.subscribe((session) => {
          currentStatus = session.status;
          setSessionStatus(session.status);
          setSessionMethod(session.method);
          setDialogsAvailable(canConfigureSession(session));
          if (session.status === "inspection") {
            closeReplayRef.current();
          }
        });
        setController(createdController);
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "无法初始化魔方引擎",
          );
        }
      });

    return () => {
      active = false;
      unsubscribeSession?.();
      createdController?.destroy();
      repositoryRef.current = null;
    };
  }, []);

  const retryPendingSave = async (): Promise<void> => {
    if (pendingSaves.length === 0 || !repositoryRef.current || retryingSavesRef.current) {
      return;
    }
    retryingSavesRef.current = true;
    setRetryingSaves(true);
    setHistoryError(null);
    try {
      for (const record of pendingSaves) {
        try {
          await repositoryRef.current.save(record);
          unsavedRecordsRef.current.delete(record.id);
          setRecords((current) => mergeRecords(current, [record]));
          rememberBldRecord(record);
          setPendingSaves((current) => current.filter((item) => item.id !== record.id));
        } catch (error) {
          setHistoryError(error instanceof Error ? error.message : "记录保存失败");
        }
      }
    } finally {
      retryingSavesRef.current = false;
      setRetryingSaves(false);
    }
  };

  const deleteRecord = async (record: SolveRecord): Promise<void> => {
    if (!repositoryRef.current || historyBusy) {
      return;
    }
    if (!window.confirm("删除这条历史记录？此操作无法撤销。")) {
      return;
    }
    setHistoryBusy(true);
    setHistoryError(null);
    try {
      await repositoryRef.current.delete(record.id);
      setRecords((current) =>
        current.filter((item) => item.id !== record.id),
      );
      setSelectedRecord((current) =>
        current?.id === record.id ? null : current,
      );
    } catch (error) {
      setHistoryError(
        error instanceof Error ? error.message : "删除记录失败",
      );
    } finally {
      setHistoryBusy(false);
    }
  };

  const reanalyzeRecord = async (record: SolveRecord): Promise<void> => {
    if (!isBldSolveRecord(record) || reanalyzingRecordId !== null) {
      return;
    }
    setReanalyzingRecordId(record.id);
    setReanalysisMessage(null);
    try {
      if (!repositoryRef.current) {
        throw new Error("记录仓库未初始化");
      }
      const refreshed = await reanalyzeAndSaveBldSolveRecord(
        record,
        repositoryRef.current,
      );
      setRecords((current) =>
        current.map((item) =>
          item.id === refreshed.id ? refreshed : item,
        ),
      );
      setSelectedRecord(refreshed);
      setReanalysisMessage("重新分析完成并已保存");
    } catch (error) {
      setReanalysisMessage(
        `重新分析失败：${
          error instanceof Error ? error.message : "未知错误"
        }`,
      );
    } finally {
      setReanalyzingRecordId(null);
    }
  };

  const groupRecords = records.filter(
    (record) => getSolveGroup(record) === historyGroup,
  );

  const clearRecords = async (): Promise<void> => {
    if (
      !repositoryRef.current ||
      historyBusy ||
      groupRecords.length === 0
    ) {
      return;
    }
    if ([...unsavedRecordsRef.current.values()].some((record) => getSolveGroup(record) === historyGroup)) {
      setHistoryError("请先保存本组待处理记录后再清空");
      return;
    }
    if (
      !window.confirm(
        `清空第 ${historyGroup} 组的全部历史记录？此操作无法撤销。`,
      )
    ) {
      return;
    }
    setHistoryBusy(true);
    setHistoryError(null);
    try {
      await repositoryRef.current.replaceGroup(historyGroup, []);
      const clearedIds = new Set(groupRecords.map((record) => record.id));
      setRecords((current) =>
        current.filter((record) => !clearedIds.has(record.id)),
      );
      setSelectedRecord((current) =>
        current && clearedIds.has(current.id) ? null : current,
      );
      setAutoReplayPending(false);
    } catch (error) {
      setHistoryError(
        error instanceof Error ? error.message : "清空记录失败",
      );
    } finally {
      setHistoryBusy(false);
    }
  };

  const exportHistoryGroup = (): void => {
    downloadJson(
      datedJsonFilename(`kyubic-group-${historyGroup}-records`),
      createHistoryGroupData(historyGroup, groupRecords),
    );
  };

  const importHistoryGroup = async (
    value: unknown,
  ): Promise<number | null> => {
    if (!repositoryRef.current || historyBusy) {
      throw new Error("记录仓库尚未准备好");
    }
    if ([...unsavedRecordsRef.current.values()].some((record) => getSolveGroup(record) === historyGroup) || feedbackSaveRef.current || reanalyzingRecordId) {
      throw new Error("请先保存待处理记录，并等待当前数据操作完成后再导入");
    }
    const parsedRecords = parseHistoryGroupData(value, historyGroup);
    if (
      !window.confirm(
        `导入 ${parsedRecords.length} 条记录并覆盖第 ${historyGroup} 组？其他组不会受影响。`,
      )
    ) {
      return null;
    }

    const occupiedIds = new Set(
      records
        .filter((record) => getSolveGroup(record) !== historyGroup)
        .map((record) => record.id),
    );
    const importedIds = new Set(occupiedIds);
    const importedRecords = parsedRecords.map((record) => {
      let id = record.id;
      while (importedIds.has(id)) {
        id = globalThis.crypto.randomUUID();
      }
      importedIds.add(id);
      return id === record.id ? record : { ...record, id };
    });

    setHistoryBusy(true);
    setHistoryError(null);
    try {
      await repositoryRef.current.replaceGroup(
        historyGroup,
        importedRecords,
      );
      setRecords((current) =>
        mergeRecords(
          current.filter(
            (record) => getSolveGroup(record) !== historyGroup,
          ),
          importedRecords,
        ),
      );
      setSelectedRecord((current) =>
        current && getSolveGroup(current) === historyGroup ? null : current,
      );
      setAutoReplayPending(false);
      return importedRecords.length;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "导入组别记录失败";
      setHistoryError(message);
      throw new Error(message);
    } finally {
      setHistoryBusy(false);
    }
  };

  const openHistorySummary = (): void => {
    if (!controller || !canConfigureSession(controller.getState())) return;
    controller?.setInputSuspended(true);
    setHistorySummaryOpen(true);
  };

  const closeHistorySummary = (): void => {
    setHistorySummaryOpen(false);
    controller?.setInputSuspended(false);
  };

  const saveSettings = async (
    nextSettings: AppSettingsV8,
    bldAdaptiveFormulaWeight: number,
  ): Promise<void> => {
    const saved = settingsRepositoryRef.current?.save(nextSettings);
    if (!saved) {
      throw new Error("无法保存设置");
    }
    const keepScramble =
      bldAdaptiveFormulaWeight ===
        (solvePreferences.bldAdaptiveFormulaWeight ??
          DEFAULT_BLD_ADAPTIVE_FORMULA_WEIGHT) &&
      JSON.stringify(saved) === JSON.stringify({
        ...settings,
        manualTimer: saved.manualTimer,
        display: {
          ...settings.display,
          gyroFollowEnabled: saved.display.gyroFollowEnabled,
        },
      });
    const savedPreferences = keepScramble
      ? null
      : solvePreferenceRepositoryRef.current!.save({
          ...solvePreferences,
          bldAdaptiveFormulaWeight,
        });
    controller?.setManualTimerEnabled(saved.manualTimer.enabled);
    setSettings(saved);
    if (!savedPreferences) {
      return;
    }
    controller?.setCfopCrossColors(saved.methods.cfop.crossColors);
    controller?.setBldSettings(saved.methods.bld);
    controller?.setBldRecommendation(
      createBldRecommendationSnapshot(
        solvePreferences.bldRecommendationMode,
        formulaEntries,
        mnemonicEntries,
        knowledgeCards,
        recentBldTrainingCardIds(records),
        Date.now(),
        savedPreferences.bldAdaptiveFormulaWeight ??
          DEFAULT_BLD_ADAPTIVE_FORMULA_WEIGHT,
      ),
    );
    setSolvePreferences(savedPreferences);
    setSelectedRecord(null);
    setAutoReplayPending(false);
    controller?.reset();
  };

  const saveSolvePreferences = (
    patch: Partial<SolvePreferencesV3>,
  ): void => {
    setSolvePreferences((current) =>
      solvePreferenceRepositoryRef.current?.save({
        ...current,
        ...patch,
        version: 3,
      }) ?? { ...current, ...patch, version: 3 },
    );
  };

  const buildLocalDataBackup = async (): Promise<LocalDataBackupV2> => {
    const repository = bldLibraryRepositoryRef.current!;
    const [formulas, mnemonics, cards, savedRecords] = await Promise.all([
      repository.listFormulas(),
      repository.listMnemonics(),
      repository.listKnowledgeCards(),
      repositoryRef.current!.list(),
    ]);
    const allRecords = mergeRecords(savedRecords, [...unsavedRecordsRef.current.values()]);
    const context = recentContextRef.current ?? recentBldTrainingCardIds(
      allRecords,
    );
    if (recentContextRef.current === null) {
      storeRecentBldContext(context);
    }
    const exportedAt = new Date().toISOString();
    return createLocalDataBackup(
      {
        formulas,
        mnemonics,
        knowledgeCards: cards,
        settings,
        solvePreferences,
        recentBldTrainingCardIds: context,
        historyGroups: ([1, 2, 3, 4, 5] as const).map((group) =>
          createHistoryGroupData(
            group,
            allRecords.filter((record) => getSolveGroup(record) === group),
            exportedAt,
          )
        ),
      },
      exportedAt,
    );
  };

  const exportLocalData = async (): Promise<void> => {
    downloadJson(
      datedJsonFilename("kyubic-local-backup"),
      await buildLocalDataBackup(),
    );
  };

  const importLocalData = async (value: unknown): Promise<boolean> => {
    if (!controller || !canConfigureSession(controller.getState()) || unsavedRecordsRef.current.size > 0 || feedbackSaveRef.current || historyBusy || reanalyzingRecordId || historyLoading) {
      throw new Error("请先保存待处理记录，并等待当前数据操作完成后再导入");
    }
    const backup = parseLocalDataBackup(value);
    const importedRecords = backup.version === 2
      ? backup.data.historyGroups.flatMap((group) => group.records)
      : null;
    if (!window.confirm(
      importedRecords
        ? "导入会替换当前公式、联想词、熟悉度、设置、求解偏好和第 1–5 组历史记录。继续吗？"
        : "这是旧版备份，将替换当前公式、联想词、熟悉度、设置和求解偏好，但保留历史记录。继续吗？",
    )) {
      return false;
    }
    const libraryRepository = bldLibraryRepositoryRef.current!;
    await restoreLocalDataBackup(backup, () => libraryRepository.replaceBackupData(
        backup.data.formulas,
        backup.data.mnemonics,
        backup.data.knowledgeCards,
        importedRecords ?? undefined,
    ));

    setFormulaEntries(backup.data.formulas);
    setMnemonicEntries(backup.data.mnemonics);
    setKnowledgeCards(backup.data.knowledgeCards);
    setSettings(backup.data.settings);
    setSolvePreferences(backup.data.solvePreferences);
    storeRecentBldContext(backup.data.recentBldTrainingCardIds);
    if (importedRecords) {
      setRecords(mergeRecords([], importedRecords));
    }
    setSelectedRecord(null);
    setAutoReplayPending(false);
    controller?.setCfopCrossColors(
      backup.data.settings.methods.cfop.crossColors,
    );
    controller?.setBldSettings(backup.data.settings.methods.bld);
    controller?.setManualTimerEnabled(backup.data.settings.manualTimer.enabled);
    controller?.setBldRecommendation(
      createBldRecommendationSnapshot(
        backup.data.solvePreferences.bldRecommendationMode,
        backup.data.formulas,
        backup.data.mnemonics,
        backup.data.knowledgeCards,
        backup.data.recentBldTrainingCardIds,
        Date.now(),
        backup.data.solvePreferences.bldAdaptiveFormulaWeight ??
          DEFAULT_BLD_ADAPTIVE_FORMULA_WEIGHT,
      ),
    );
    controller?.setMethod(backup.data.solvePreferences.method);
    controller?.setBldMnemonicPractice(backup.data.solvePreferences.bldMnemonicPractice);
    controller?.setInputMode(backup.data.solvePreferences.inputMode);
    if (backup.data.solvePreferences.method === "bld") {
      controller?.setBldFilter(backup.data.solvePreferences.bldFilter);
      controller?.setBldCodeLengthLimit(
        backup.data.solvePreferences.bldCodeLengthLimit,
      );
    }
    controller?.reset();
    return true;
  };

  const openFormulaLibrary = (prefill?: FormulaLibraryPrefill): void => {
    if (!controller || !canConfigureSession(controller.getState())) return;
    controller?.setInputSuspended(true);
    setLibraryDialog({ kind: "formula", prefill });
  };

  const openMnemonicLibrary = (prefill?: string): void => {
    if (!controller || !canConfigureSession(controller.getState())) return;
    controller?.setInputSuspended(true);
    setLibraryDialog({ kind: "mnemonic", prefill });
  };

  const browseMnemonicLibrary = (): void => {
    if (!controller || !canConfigureSession(controller.getState())) return;
    controller?.setInputSuspended(true);
    setLibraryDialog({ kind: "mnemonic", initialView: "browse" });
  };

  const closeLibrary = (): void => {
    setLibraryDialog(null);
    controller?.setInputSuspended(false);
  };

  const saveFormulaEntry = async (
    entry: FormulaEntryV1,
    previousKey?: string,
  ): Promise<void> => {
    await bldLibraryRepositoryRef.current!.saveFormula(entry, previousKey);
    setFormulaEntries((current) => {
      const entries = new Map(current.map((item) => [formulaKey(item), item]));
      if (previousKey) {
        entries.delete(previousKey);
      }
      entries.set(formulaKey(entry), structuredClone(entry));
      return [...entries.values()];
    });
  };

  const saveMnemonicEntry = async (
    entry: MnemonicEntryV2,
    previousKey?: string,
  ): Promise<void> => {
    await bldLibraryRepositoryRef.current!.saveMnemonic(entry, previousKey);
    setMnemonicEntries((current) => {
      const entries = new Map(current.map((item) => [item.code, item]));
      if (previousKey) {
        entries.delete(previousKey);
      }
      entries.set(entry.code, structuredClone(entry));
      return [...entries.values()];
    });
  };

  const importFormulaEntries = async (
    entries: FormulaEntryV1[],
  ): Promise<void> => {
    await bldLibraryRepositoryRef.current!.importFormulas(entries);
    setFormulaEntries((current) => {
      const merged = new Map(current.map((item) => [formulaKey(item), item]));
      for (const entry of entries) {
        merged.set(formulaKey(entry), structuredClone(entry));
      }
      return [...merged.values()];
    });
  };

  const importMnemonicEntries = async (
    entries: MnemonicEntryV2[],
  ): Promise<void> => {
    await bldLibraryRepositoryRef.current!.importMnemonics(entries);
    setMnemonicEntries((current) => {
      const merged = new Map(current.map((item) => [item.code, item]));
      for (const entry of entries) {
        merged.set(entry.code, structuredClone(entry));
      }
      return [...merged.values()];
    });
  };

  const replaceMnemonicEntries = async (
    entries: MnemonicEntryV2[],
  ): Promise<MnemonicEntryV2[]> => {
    const saved = await bldLibraryRepositoryRef.current!.replaceMnemonics(
      entries,
    );
    setMnemonicEntries(saved);
    return saved;
  };

  const settleKnowledgeFeedback = (
    record: SolveRecord,
  ): Promise<void> => {
    if (!isBldSolveRecord(record) || record.bld.knowledgeFeedback) {
      return Promise.resolve();
    }
    if (feedbackSaveRef.current?.id === record.id) {
      return feedbackSaveRef.current.promise;
    }
    const promise = (async () => {
      const saved = await repositoryRef.current!.saveBldKnowledgeFeedback(record.id, knowledgeIssues);
      setKnowledgeCards(saved.cards);
      setRecords((current) => mergeRecords(current, [saved.record]));
      setSelectedRecord((current) =>
        current?.id === saved.record.id ? saved.record : current
      );
      setLatestFeedbackRecordId(null);
      setKnowledgeIssues([]);
      setHistoryError(null);
    })().finally(() => {
      if (feedbackSaveRef.current?.id === record.id) {
        feedbackSaveRef.current = null;
      }
    });
    feedbackSaveRef.current = { id: record.id, promise };
    return promise;
  };

  const closeReplay = async (record: SolveRecord): Promise<void> => {
    if (latestFeedbackRecordId === record.id && isBldSolveRecord(record)) {
      try {
        await settleKnowledgeFeedback(record);
      } catch (error) {
        setHistoryError(
          error instanceof Error ? error.message : "反馈保存失败",
        );
        return;
      }
    }
    setLatestFeedbackRecordId(null);
    setKnowledgeIssues([]);
    setSelectedRecord(null);
    setReanalysisMessage(null);
  };

  closeReplayRef.current = () => {
    if (selectedRecord) {
      void closeReplay(selectedRecord);
    }
  };

  if (loadError) {
    return (
      <main className="boot-state is-error">
        <h1>魔方引擎启动失败</h1>
        <p>{loadError}</p>
      </main>
    );
  }

  if (!controller) {
    return (
      <main className="boot-state">
        <span>正在初始化</span>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <HistorySidebar
        records={groupRecords}
        status={sessionStatus}
        loading={historyLoading}
        busy={historyBusy}
        dialogsAvailable={dialogsAvailable}
        error={historyError}
        onReplay={(record) => {
          setLatestFeedbackRecordId(null);
          setKnowledgeIssues([]);
          setReanalysisMessage(null);
          setSelectedRecord(record);
        }}
        onDelete={(record) => void deleteRecord(record)}
        onClear={() => void clearRecords()}
        onSummary={openHistorySummary}
        group={historyGroup}
        onGroupChange={(group) => {
          const savedGroup =
            historyGroupRepositoryRef.current?.save(group) ?? group;
          setHistoryGroup(savedGroup);
          controller.setRecordGroup(savedGroup);
          setSelectedRecord((current) =>
            current && getSolveGroup(current) !== savedGroup
              ? null
              : current,
          );
        }}
      />
      {historySummaryOpen ? (
        <HistorySummaryDialog
          group={historyGroup}
          records={groupRecords}
          onCancel={closeHistorySummary}
          onExport={exportHistoryGroup}
          onImport={importHistoryGroup}
        />
      ) : null}
      <div className="main-shell">
        <SolvePage
          controller={controller}
          settings={settings}
          onSaveSettings={saveSettings}
          onExportLocalData={exportLocalData}
          onImportLocalData={importLocalData}
          onMethodChange={(method) => saveSolvePreferences({ method })}
          onInputModeChange={(inputMode) =>
            saveSolvePreferences({ inputMode })
          }
          onBldFilterChange={(bldFilter) =>
            saveSolvePreferences({ bldFilter })
          }
          onBldCodeLengthLimitChange={(bldCodeLengthLimit) =>
            saveSolvePreferences({ bldCodeLengthLimit })
          }
          onBldMnemonicPracticeChange={(bldMnemonicPractice) =>
            saveSolvePreferences({ bldMnemonicPractice })
          }
          bldAdaptiveFormulaWeight={
            solvePreferences.bldAdaptiveFormulaWeight ??
              DEFAULT_BLD_ADAPTIVE_FORMULA_WEIGHT
          }
          bldRecommendationMode={solvePreferences.bldRecommendationMode}
          onBldRecommendationModeChange={(bldRecommendationMode) =>
            saveSolvePreferences({ bldRecommendationMode })
          }
          replayOpen={selectedRecord !== null}
          suppressScramble={autoReplayPending}
          formulas={formulaEntries}
          mnemonics={mnemonicEntries}
          knowledgeCards={knowledgeCards}
          onOpenFormulaLibrary={openFormulaLibrary}
          onOpenMnemonicLibrary={openMnemonicLibrary}
          onBrowseMnemonicLibrary={browseMnemonicLibrary}
        />
        {selectedRecord ? (
          <ReplayPage
            record={selectedRecord}
            settings={settings}
            onClose={() => {
              void closeReplay(selectedRecord);
            }}
            onReanalyze={() => void reanalyzeRecord(selectedRecord)}
            reanalyzing={reanalyzingRecordId === selectedRecord.id}
            reanalysisMessage={reanalysisMessage}
            offsetForBldGenerator={sessionMethod === "bld"}
            formulas={formulaEntries}
            mnemonics={mnemonicEntries}
            knowledgeCards={knowledgeCards}
            onOpenFormulaLibrary={openFormulaLibrary}
            onOpenMnemonicLibrary={openMnemonicLibrary}
            showKnowledgeFeedback={
              selectedRecord.id === latestFeedbackRecordId &&
              isBldSolveRecord(selectedRecord) &&
              !selectedRecord.bld.knowledgeFeedback
            }
            knowledgeIssues={knowledgeIssues}
            onKnowledgeIssuesChange={setKnowledgeIssues}
          />
        ) : null}
        {pendingSaves.length > 0 ? (
          <div className="save-error-bar" role="alert">
            <span>{pendingSaves.length} 条记录保存失败</span>
            <button type="button" disabled={retryingSaves} onClick={() => void retryPendingSave()}>
              重试
            </button>
            <button type="button" onClick={() => void exportLocalData().catch((error: unknown) =>
              setHistoryError(error instanceof Error ? error.message : "导出失败"),
            )}>导出含未保存记录的备份</button>
          </div>
        ) : null}
        {libraryDialog?.kind === "formula" ? (
          <FormulaLibraryDialog
            entries={formulaEntries}
            settings={settings.methods.bld}
            prefill={libraryDialog.prefill}
            loadError={libraryError}
            onSave={saveFormulaEntry}
            onImport={importFormulaEntries}
            onCancel={closeLibrary}
          />
        ) : null}
        {libraryDialog?.kind === "mnemonic" ? (
          <MnemonicLibraryDialog
            entries={mnemonicEntries}
            settings={settings.methods.bld}
            prefill={libraryDialog.prefill}
            initialView={libraryDialog.initialView}
            loadError={libraryError}
            onSave={saveMnemonicEntry}
            onImport={importMnemonicEntries}
            onReplace={replaceMnemonicEntries}
            onCancel={closeLibrary}
          />
        ) : null}
      </div>
      <PwaStatus
        canUpdate={
          sessionStatus === "ready" &&
          unsavedRecordsRef.current.size === 0 &&
          !autoReplayPending &&
          libraryDialog === null
        }
      />
    </div>
  );
}
