import { useEffect, useRef, useState } from "react";
import { createCubeStateTracker } from "../cube/cubeStateTracker";
import { HistorySidebar } from "../history/HistorySidebar";
import { HistoryGroupRepository } from "../history/HistoryGroupRepository";
import { LocalSolveRepository } from "../records/LocalSolveRepository";
import type { SolveRepository } from "../records/SolveRepository";
import { ReplayPage } from "../replay/ReplayPage";
import { CubingScrambleGenerator } from "../scramble/cubingScrambleGenerator";
import { BldScrambleClient } from "../bld/bldScrambleClient";
import {
  DEFAULT_APP_SETTINGS,
  type AppSettingsV2,
} from "../settings/appSettings";
import { AppSettingsRepository } from "../settings/appSettingsRepository";
import {
  createSolveSessionController,
  type SolveSessionController,
} from "../session/solveSessionController";
import { SolvePage } from "../solve/SolvePage";
import {
  SolvePreferenceRepository,
  type SolvePreferencesV1,
} from "../solve/SolvePreferenceRepository";
import type {
  AiReplayAnalysis,
  SolveGroup,
  SolveMethod,
  SolveRecord,
} from "../types/records";
import type { SessionStatus } from "../types/session";
import { getSolveGroup } from "../records/solveResult";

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

export function App(): React.JSX.Element {
  const settingsRepositoryRef = useRef<AppSettingsRepository | null>(null);
  if (!settingsRepositoryRef.current) {
    settingsRepositoryRef.current = new AppSettingsRepository();
  }
  const [settings, setSettings] = useState<AppSettingsV2>(() =>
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
    useState<SolvePreferencesV1>(() =>
      solvePreferenceRepositoryRef.current?.load() ?? {
        version: 1,
        method: "cfop",
        inputMode: "keyboard",
      },
    );
  const [records, setRecords] = useState<SolveRecord[]>([]);
  const [selectedRecord, setSelectedRecord] =
    useState<SolveRecord | null>(null);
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
  const [controller, setController] =
    useState<SolveSessionController | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const repositoryRef = useRef<SolveRepository | null>(null);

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
        createdController = createSolveSessionController(
          tracker,
          repository,
          {
            onRecordCreated() {
              if (active) {
                setAutoReplayPending(true);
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
          },
          new CubingScrambleGenerator(),
          {
            cfopCrossColors: settings.methods.cfop.crossColors,
            bldSettings: settings.methods.bld,
            bldScrambleGenerator: new BldScrambleClient(),
            recordGroup: historyGroup,
            initialMethod: solvePreferences.method,
            initialInputMode: solvePreferences.inputMode,
          },
        );
        unsubscribeSession = createdController.subscribe((session) => {
          currentStatus = session.status;
          setSessionStatus(session.status);
          setSessionMethod(session.method);
          if (session.status === "inspection") {
            setSelectedRecord(null);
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
    nextSettings: AppSettingsV2,
  ): Promise<void> => {
    const saved = settingsRepositoryRef.current?.save(nextSettings);
    if (!saved) {
      throw new Error("无法保存设置");
    }
    controller?.setCfopCrossColors(saved.methods.cfop.crossColors);
    controller?.setBldSettings(saved.methods.bld);
    setSettings(saved);
    setSelectedRecord(null);
    setAutoReplayPending(false);
    controller?.reset();
  };

  const saveSolvePreferences = (
    patch: Partial<SolvePreferencesV1>,
  ): void => {
    setSolvePreferences((current) =>
      solvePreferenceRepositoryRef.current?.save({
        ...current,
        ...patch,
        version: 1,
      }) ?? { ...current, ...patch, version: 1 },
    );
  };

  const saveAiAnalysis = async (
    recordId: string,
    analysis: AiReplayAnalysis,
  ): Promise<void> => {
    const saveAnalysis = repositoryRef.current?.saveAiAnalysis;
    if (!saveAnalysis) {
      throw new Error("当前记录仓库不支持 AI 分析持久化");
    }
    setHistoryError(null);
    const updated = await saveAnalysis.call(
      repositoryRef.current,
      recordId,
      analysis,
    );
    setRecords((current) => mergeRecords(current, [updated]));
    setSelectedRecord((current) =>
      current?.id === updated.id ? updated : current,
    );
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
        onReplay={setSelectedRecord}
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
          replayOpen={selectedRecord !== null}
          suppressScramble={autoReplayPending}
        />
        {selectedRecord ? (
          <ReplayPage
            record={selectedRecord}
            settings={settings}
            onSaveAiAnalysis={saveAiAnalysis}
            offsetForBldGenerator={sessionMethod === "bld"}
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
      </div>
    </div>
  );
}
