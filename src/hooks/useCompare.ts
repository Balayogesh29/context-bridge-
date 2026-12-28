import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '../api';
import {
  AlternativeAnswer,
  ChatMessage,
  ChatThread,
  CompareResultEntry,
  CompareRound,
  MemoryItem,
  ProviderConfig,
  ProviderId,
} from '../types';

interface UseCompareParams {
  activeThread: ChatThread | undefined;
  providers: Record<ProviderId, ProviderConfig> | null;
  attachedMemories: MemoryItem[];
  applyCompareSelection: (
    chosenProviderId: ProviderId,
    messagesToAppend: ChatMessage[]
  ) => void;
}

export function useCompare({
  activeThread,
  providers,
  attachedMemories,
  applyCompareSelection,
}: UseCompareParams) {
  const [isComparePanelOpen, setIsComparePanelOpen] = useState(false);
  const [isComparisonViewOpen, setIsComparisonViewOpen] = useState(false);
  const [selectedCompareProviders, setSelectedCompareProviders] = useState<
    ProviderId[]
  >([]);
  const [comparisonModels, setComparisonModels] = useState<ProviderId[]>([]);
  const [rounds, setRounds] = useState<CompareRound[]>([]);
  const [activeRoundIndex, setActiveRoundIndex] = useState(0);
  const [composerText, setComposerText] = useState('');
  const [compareIncludeContext, setCompareIncludeContext] = useState(true);

  const compareButtonRef = useRef<HTMLButtonElement>(null);
  const cancelStreamsRef = useRef<Array<() => void>>([]);
  const requestAbortRef = useRef<AbortController | null>(null);

  const clearCompareTimers = useCallback(() => {
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    cancelStreamsRef.current.forEach((cancel) => cancel());
    cancelStreamsRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearCompareTimers();
  }, [clearCompareTimers]);

  const isAnyModelRunning = rounds.some((round) =>
    Object.values(round.results).some(
      (entry) => entry?.status === 'loading' || entry?.status === 'streaming'
    )
  );

  const updateRoundEntry = (
    roundId: number,
    providerId: ProviderId,
    patch: Partial<CompareResultEntry>
  ) => {
    setRounds((prev) =>
      prev.map((round) => {
        if (round.id !== roundId) return round;
        const existing = round.results[providerId];
        if (!existing) return round;
        return {
          ...round,
          results: {
            ...round.results,
            [providerId]: { ...existing, ...patch },
          },
        };
      })
    );
  };

  const handleCompareFromChat = () => {
    setIsComparePanelOpen(true);
  };

  const handleCloseComparePanel = () => {
    setIsComparePanelOpen(false);
    window.requestAnimationFrame(() => {
      compareButtonRef.current?.focus();
    });
  };

  const handleStartComparison = ({
    selectedIds,
    question,
    includeContext,
  }: {
    selectedIds: ProviderId[];
    question: string;
    includeContext: boolean;
  }) => {
    if (!activeThread || !providers) return;
    clearCompareTimers();

    const controller = new AbortController();
    requestAbortRef.current = controller;

    const activeProvider = activeThread.activeProviderId;
    const initialModels: ProviderId[] = [activeProvider, ...selectedIds];
    setSelectedCompareProviders(selectedIds);
    setComparisonModels(initialModels);
    setCompareIncludeContext(includeContext);
    setComposerText('');
    setIsComparePanelOpen(false);

    void api
      .generateCompareResults(
        {
          question,
          includeContext,
          activeProviderId: activeProvider,
          thread: activeThread,
          providers,
          attachedMemories,
          modelIds: selectedIds,
          reuseCurrentAnswer: true,
        },
        controller.signal
      )
      .then((initialResults) => {
        if (controller.signal.aborted) return;
        const roundId = Date.now();
        const firstRound: CompareRound = {
          id: roundId,
          prompt: question,
          includeContext,
          results: initialResults,
        };

        setRounds([firstRound]);
        setActiveRoundIndex(0);
        setIsComparisonViewOpen(true);

        const cancel = api.streamCompareRound({
          modelsToRun: selectedIds,
          resultsMap: initialResults,
          onUpdate: (providerId, patch) =>
            updateRoundEntry(roundId, providerId, patch),
        });
        cancelStreamsRef.current.push(cancel);
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      });
  };

  const handleSendNewRound = (promptText: string) => {
    if (!activeThread || !providers) return;
    clearCompareTimers();

    const controller = new AbortController();
    requestAbortRef.current = controller;

    void api
      .generateCompareResults(
        {
          question: promptText,
          includeContext: compareIncludeContext,
          activeProviderId: activeThread.activeProviderId,
          thread: activeThread,
          providers,
          attachedMemories,
          modelIds: comparisonModels,
        },
        controller.signal
      )
      .then((resultsMap) => {
        if (controller.signal.aborted) return;
        const roundId = Date.now();
        const newRound: CompareRound = {
          id: roundId,
          prompt: promptText,
          includeContext: compareIncludeContext,
          results: resultsMap,
        };

        setRounds((prev) => {
          const next = [...prev, newRound];
          setActiveRoundIndex(next.length - 1);
          return next;
        });
        setComposerText('');

        const cancel = api.streamCompareRound({
          modelsToRun: comparisonModels,
          resultsMap,
          onUpdate: (providerId, patch) =>
            updateRoundEntry(roundId, providerId, patch),
        });
        cancelStreamsRef.current.push(cancel);
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      });
  };

  const handleStopRunning = () => {
    clearCompareTimers();
    setRounds((prev) =>
      prev.map((round) => {
        const nextResults: Partial<Record<ProviderId, CompareResultEntry>> = {};
        (Object.keys(round.results) as ProviderId[]).forEach((id) => {
          const entry = round.results[id];
          if (!entry) return;
          if (entry.status === 'loading' || entry.status === 'streaming') {
            nextResults[id] = {
              ...entry,
              status: 'done',
              text: entry.text || '(Stopped before completion)',
            };
          } else {
            nextResults[id] = entry;
          }
        });
        return { ...round, results: nextResults };
      })
    );
  };

  const handleRemoveCompareModel = (providerId: ProviderId) => {
    if (comparisonModels.length <= 2) return;
    setComparisonModels((prev) => prev.filter((id) => id !== providerId));
  };

  const handleAddCompareModel = (providerId: ProviderId) => {
    if (!activeThread || !providers) return;
    if (comparisonModels.includes(providerId)) return;
    setComparisonModels((prev) => [...prev, providerId]);

    const latestIndex = rounds.length - 1;
    const latestRound = rounds[latestIndex];
    if (!latestRound) return;

    const controller = new AbortController();
    requestAbortRef.current = controller;

    void api
      .generateSingleCompareEntry(
        {
          providerId,
          question: latestRound.prompt,
          includeContext: latestRound.includeContext,
          isCurrent: providerId === activeThread.activeProviderId,
          thread: activeThread,
          provider: providers[providerId],
          attachedMemories,
        },
        controller.signal
      )
      .then((newEntry) => {
        if (controller.signal.aborted) return;
        setRounds((prev) =>
          prev.map((r, idx) =>
            idx === latestIndex
              ? { ...r, results: { ...r.results, [providerId]: newEntry } }
              : r
          )
        );
        setActiveRoundIndex(latestIndex);

        const cancel = api.streamCompareColumn({
          providerId,
          fullText: newEntry.fullText,
          onUpdate: (patch) =>
            updateRoundEntry(latestRound.id, providerId, patch),
        });
        cancelStreamsRef.current.push(cancel);
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      });
  };

  const handleRetryCompareColumn = (
    roundIndex: number,
    providerId: ProviderId
  ) => {
    const targetRound = rounds[roundIndex];
    const entry = targetRound?.results[providerId];
    if (!targetRound || !entry) return;

    updateRoundEntry(targetRound.id, providerId, {
      status: 'loading',
      text: '',
      errorMessage: undefined,
    });

    const cancel = api.streamCompareColumn({
      providerId,
      fullText: entry.fullText,
      onUpdate: (patch) => updateRoundEntry(targetRound.id, providerId, patch),
    });
    cancelStreamsRef.current.push(cancel);
  };

  const handleBackToChatFromCompare = () => {
    clearCompareTimers();
    setIsComparisonViewOpen(false);
    window.requestAnimationFrame(() => {
      compareButtonRef.current?.focus();
    });
  };

  const handlePickCompareAnswer = (chosenProviderId: ProviderId) => {
    if (!activeThread || !providers) return;
    clearCompareTimers();

    const activeProvider = activeThread.activeProviderId;
    const threadMessages = activeThread.messages;
    const lastUserMsg = [...threadMessages]
      .reverse()
      .find((m) => m.type === 'user');
    const isSingleUnchangedCurrent =
      rounds.length === 1 &&
      chosenProviderId === activeProvider &&
      rounds[0]?.prompt.trim() === (lastUserMsg?.content ?? '').trim();

    if (isSingleUnchangedCurrent) {
      setIsComparisonViewOpen(false);
      window.requestAnimationFrame(() => {
        compareButtonRef.current?.focus();
      });
      return;
    }

    const chosenProv = providers[chosenProviderId];
    const isSwitchingModel = chosenProviderId !== activeProvider;
    const messagesToAppend: ChatMessage[] = [];

    const now = new Date().toISOString();
    if (isSwitchingModel) {
      messagesToAppend.push({
        id: `switch-${crypto.randomUUID()}`,
        type: 'switch-notice',
        providerId: chosenProviderId,
        content: `Switched to ${chosenProv.name}: messages and memory carried over`,
        timestamp: 'Just now',
        createdAt: now,
      });
    }

    rounds.forEach((round) => {
      const chosenEntry = round.results[chosenProviderId];
      if (!chosenEntry) return;

      const userMsgId = `compare-u-${crypto.randomUUID()}`;
      const assistantMsgId = `compare-a-${crypto.randomUUID()}`;

      const alternatives: AlternativeAnswer[] = (
        Object.values(round.results) as CompareResultEntry[]
      )
        .filter(
          (entry) =>
            entry.providerId !== chosenProviderId &&
            Boolean(entry.text || entry.fullText)
        )
        .map((entry) => ({
          providerId: entry.providerId,
          model: entry.model,
          text: entry.text || entry.fullText,
        }));

      messagesToAppend.push({
        id: userMsgId,
        type: 'user',
        content: round.prompt,
        timestamp: 'Just now',
        createdAt: now,
      });

      messagesToAppend.push({
        id: assistantMsgId,
        type: 'assistant',
        providerId: chosenProviderId,
        model:
          chosenEntry.model ||
          chosenProv.selectedModel ||
          chosenProv.availableModels[0] ||
          'default',
        content: chosenEntry.text || chosenEntry.fullText,
        usedMemories: round.includeContext
          ? attachedMemories.map((m) => m.label)
          : undefined,
        alternatives,
        timestamp: 'Just now',
        createdAt: now,
      });
    });

    applyCompareSelection(chosenProviderId, messagesToAppend);
    setIsComparisonViewOpen(false);
  };

  return {
    isComparePanelOpen,
    setIsComparePanelOpen,
    isComparisonViewOpen,
    setIsComparisonViewOpen,
    selectedCompareProviders,
    setSelectedCompareProviders,
    comparisonModels,
    rounds,
    activeRoundIndex,
    setActiveRoundIndex,
    composerText,
    setComposerText,
    compareIncludeContext,
    setCompareIncludeContext,
    isAnyModelRunning,
    compareButtonRef,
    clearCompareTimers,
    handleCompareFromChat,
    handleCloseComparePanel,
    handleStartComparison,
    handleSendNewRound,
    handleStopRunning,
    handleRemoveCompareModel,
    handleAddCompareModel,
    handleRetryCompareColumn,
    handleBackToChatFromCompare,
    handlePickCompareAnswer,
  };
}
