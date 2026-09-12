import { useEffect, useRef, useState } from "react";
import { createCubeStateTracker } from "../cube/cubeStateTracker";
import { HistorySidebar } from "../history/HistorySidebar";
import { HistoryGroupRepository } from "../history/HistoryGroupRepository";
import { LocalSolveRepository } from "../records/LocalSolveRepository";
import type { SolveRepository } from "../records/SolveRepository";
import {
  reanalyzeAndSaveBldSolveRecord,
  saveBldKnowledgeFeedback,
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
import { createBldRecommendationSnapshot } from "../bld/bldRecommendation";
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
    | { kind: "mnemonic"; prefill?: string }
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
  const [pendingSave, setPendingSave] =
    useState<SolveRecord | null>(null);
  const [autoReplayPending, setAutoReplayPending] = useState(false);
  const [sessionStatus, setSessionStatus] =
    useState<SessionStatus>("ready");
  const [sessionMethod, setSessionMethod] =
    useState<SolveMethod>("cfop");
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
  const [reanalyzingRecordId, setReanalyzingRecordId] =
    useState<string | null>(null);
  const [reanalysisMessage, setReanalysisMessage] =
    useState<string | null>(null);
  const [controller, setController] =
    useState<SolveSessionController | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const repositoryRef = useRef<SolveRepository | null>(null);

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
        recentBldTrainingCardIds(records),
      ),
    );
  }, [
    controller,
    formulaEntries,
    knowledgeCards,
    mnemonicEntries,
    records,
    settings,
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
              setPendingSave(null);
              setHistoryError(null);
              setRecords((current) => mergeRecords(current, [record]));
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
              setPendingSave(record);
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
            initialMethod: solvePreferences.method,
            initialInputMode: solvePreferences.inputMode,
            initialBldFilter: solvePreferences.bldFilter,
            initialBldCodeLengthLimit:
              solvePreferences.bldCodeLengthLimit,
            initialBldRecommendation: createBldRecommendationSnapshot(
              solvePreferences.bldRecommendationMode,
              formulaEntries,
              mnemonicEntries,
              knowledgeCards,
              recentBldTrainingCardIds(records),
            ),
          },
        );
        unsubscribeSession = createdController.subscribe((session) => {
          currentStatus = session.status;
          setSessionStatus(session.status);
          setSessionMethod(session.method);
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
    if (!pendingSave || !repositoryRef.current) {
      return;
    }
    setHistoryError(null);
    try {
      await repositoryRef.current.save(pendingSave);
      setRecords((current) => mergeRecords(current, [pendingSave]));
      setSelectedRecord(pendingSave);
      setPendingSave(null);
    } catch (error) {
      setHistoryError(
        error instanceof Error ? error.message : "记录保存失败",
      );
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
      await Promise.all(
        groupRecords.map((record) =>
          repositoryRef.current!.delete(record.id),
        ),
      );
      const clearedIds = new Set(groupRecords.map((record) => record.id));
      setRecords((current) =>
        current.filter((record) => !clearedIds.has(record.id)),
      );
      setSelectedRecord((current) =>
        current && clearedIds.has(current.id) ? null : current,
      );
      setPendingSave((current) =>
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

  const saveSettings = async (
    nextSettings: AppSettingsV8,
  ): Promise<void> => {
    const saved = settingsRepositoryRef.current?.save(nextSettings);
    if (!saved) {
      throw new Error("无法保存设置");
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
      ),
    );
    setSettings(saved);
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

  const openFormulaLibrary = (prefill?: FormulaLibraryPrefill): void => {
    controller?.setInputSuspended(true);
    setLibraryDialog({ kind: "formula", prefill });
  };

  const openMnemonicLibrary = (prefill?: string): void => {
    controller?.setInputSuspended(true);
    setLibraryDialog({ kind: "mnemonic", prefill });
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
      const saved = await saveBldKnowledgeFeedback({
        record,
        currentCards: knowledgeCards,
        issues: knowledgeIssues,
        saveCards: (cards) =>
          bldLibraryRepositoryRef.current!.saveKnowledgeCards(cards),
        saveRecord: (updated) => repositoryRef.current!.save(updated),
      });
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
        error={historyError}
        onReplay={(record) => {
          setLatestFeedbackRecordId(null);
          setKnowledgeIssues([]);
          setReanalysisMessage(null);
          setSelectedRecord(record);
        }}
        onDelete={(record) => void deleteRecord(record)}
        onClear={() => void clearRecords()}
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
      <div className="main-shell">
        <SolvePage
          controller={controller}
          settings={settings}
          onSaveSettings={saveSettings}
          onMethodChange={(method) =>
            saveSolvePreferences({
              method: method === "bld" ? "bld" : "cfop",
            })
          }
          onInputModeChange={(inputMode) =>
            saveSolvePreferences({ inputMode })
          }
          onBldFilterChange={(bldFilter) =>
            saveSolvePreferences({ bldFilter })
          }
          onBldCodeLengthLimitChange={(bldCodeLengthLimit) =>
            saveSolvePreferences({ bldCodeLengthLimit })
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
        {pendingSave ? (
          <div className="save-error-bar" role="alert">
            <span>记录保存失败</span>
            <button type="button" onClick={() => void retryPendingSave()}>
              重试
            </button>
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
          !pendingSave &&
          !autoReplayPending &&
          libraryDialog === null
        }
      />
    </div>
  );
}
