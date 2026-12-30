import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '../api';
import {
  ChatMessage,
  ChatThread,
  ComparisonAnswer,
  DashboardAnswer,
  MemoryItem,
  ProviderConfig,
  ProviderId,
} from '../types';

interface UseThreadsParams {
  providers: Record<ProviderId, ProviderConfig> | null;
  memories: MemoryItem[];
  attachedMemories: MemoryItem[];
  onLoadProviderModels: (
    id: ProviderId
  ) => Promise<{ ok: boolean; error?: string; selectedModel?: string }>;
  onOpenChatView: () => void;
}

function buildSourceKey(providerId: ProviderId, promptText: string): string {
  return `${providerId}::${promptText.trim()}`;
}

export function useThreads({
  providers,
  memories,
  attachedMemories,
  onLoadProviderModels,
  onOpenChatView,
}: UseThreadsParams) {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [threadsLoaded, setThreadsLoaded] = useState(false);
  const [threadsError, setThreadsError] = useState<string | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string>('');

  const [initialDashboardPrompt, setInitialDashboardPrompt] = useState('');
  const [dashboardPrompt, setDashboardPrompt] = useState('');
  const [dashboardAnswers, setDashboardAnswers] = useState<DashboardAnswer[]>(
    []
  );

  const [initialComparisonPrompt, setInitialComparisonPrompt] = useState('');
  const [comparisonPrompt, setComparisonPrompt] = useState('');
  const [comparisonAnswers, setComparisonAnswers] = useState<
    ComparisonAnswer[]
  >([]);

  const [isSendingChat, setIsSendingChat] = useState(false);
  const [chatSendError, setChatSendError] = useState<{
    threadId: string;
    content: string;
    message: string;
  } | null>(null);

  const sendingRef = useRef(false);
  const askAllAbortMapRef = useRef<Map<ProviderId, AbortController>>(new Map());
  const requestControllersRef = useRef<Set<AbortController>>(new Set());

  const fetchThreads = useCallback((signal?: AbortSignal) => {
    setThreadsError(null);
    api
      .getThreads(signal)
      .then((loaded) => {
        if (signal?.aborted) return;
        setThreads(loaded);
        setThreadsLoaded(true);
        setActiveThreadId((prev) =>
          prev && loaded.some((t) => t.id === prev)
            ? prev
            : loaded[0]?.id ?? ''
        );
      })
      .catch((err) => {
        if (!api.isAbortError(err) && !signal?.aborted) {
          setThreadsLoaded(true);
          setThreadsError(
            err instanceof Error ? err.message : 'Failed to load threads.'
          );
        }
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    fetchThreads(controller.signal);

    api
      .getDashboardInitial(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setInitialDashboardPrompt(data.prompt);
        setDashboardPrompt(data.prompt);
        setDashboardAnswers(data.answers);
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      });

    api
      .getComparisonInitial(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setInitialComparisonPrompt(data.prompt);
        setComparisonPrompt(data.prompt);
        setComparisonAnswers(data.answers);
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      });

    return () => {
      controller.abort();
      askAllAbortMapRef.current.forEach((c) => c.abort());
      askAllAbortMapRef.current.clear();
      requestControllersRef.current.forEach((c) => c.abort());
      requestControllersRef.current.clear();
    };
  }, [fetchThreads]);

  const trackController = (): AbortController => {
    const controller = new AbortController();
    requestControllersRef.current.add(controller);
    return controller;
  };

  const releaseController = (controller: AbortController) => {
    requestControllersRef.current.delete(controller);
  };

  const activeThread: ChatThread | undefined =
    threads.find((t) => t.id === activeThreadId) ?? threads[0];

  const reloadThreads = () => {
    const controller = trackController();
    fetchThreads(controller.signal);
  };

  const refreshThreadMessages = (threadId: string) => {
    const controller = trackController();
    void api
      .getThreadMessages(threadId, controller.signal)
      .then((messages) => {
        if (controller.signal.aborted) return;
        setThreads((prev) =>
          prev.map((t) => (t.id === threadId ? { ...t, messages } : t))
        );
      })
      .catch((err) => {
        if (!api.isAbortError(err)) {
          setThreadsError(
            err instanceof Error ? err.message : 'Failed to load messages.'
          );
        }
      })
      .finally(() => releaseController(controller));
  };

  const handleCreateEmptyThread = async (
    title = 'New chat',
    providerId?: ProviderId
  ): Promise<ChatThread | null> => {
    const defaultProvider: ProviderId =
      providerId ??
      (providers && providers.groq.hasKey
        ? 'groq'
        : providers
          ? (Object.values(providers).find((p) => p.hasKey)?.id ?? 'ollama')
          : 'groq');
    const controller = trackController();
    try {
      const created = await api.createThread(
        {
          title: title.trim() || 'New chat',
          activeProviderId: defaultProvider,
          privacyMode:
            defaultProvider === 'ollama' ? 'local-only' : 'cloud-allowed',
          messages: [],
        },
        controller.signal
      );
      if (controller.signal.aborted) return null;
      setThreads((prev) => [created, ...prev]);
      setActiveThreadId(created.id);
      onOpenChatView();
      return created;
    } catch (err) {
      if (!api.isAbortError(err)) {
        setThreadsError(
          err instanceof Error ? err.message : 'Failed to create thread.'
        );
      }
      return null;
    } finally {
      releaseController(controller);
    }
  };

  const handleRenameThread = async (
    threadId: string,
    title: string
  ): Promise<void> => {
    const cleaned = title.trim();
    if (!cleaned) return;
    const controller = trackController();
    try {
      const updated = await api.renameThread(
        threadId,
        cleaned,
        controller.signal
      );
      if (controller.signal.aborted) return;
      setThreads((prev) =>
        prev.map((t) =>
          t.id === threadId ? { ...t, title: updated.title } : t
        )
      );
    } catch (err) {
      if (!api.isAbortError(err)) {
        setThreadsError(
          err instanceof Error ? err.message : 'Failed to rename thread.'
        );
      }
    } finally {
      releaseController(controller);
    }
  };

  const handleDeleteThread = async (threadId: string): Promise<void> => {
    const controller = trackController();
    try {
      await api.deleteThread(threadId, controller.signal);
      if (controller.signal.aborted) return;
      setThreads((prev) => {
        const next = prev.filter((t) => t.id !== threadId);
        setActiveThreadId((current) =>
          current === threadId ? next[0]?.id ?? '' : current
        );
        return next;
      });
    } catch (err) {
      if (!api.isAbortError(err)) {
        setThreadsError(
          err instanceof Error ? err.message : 'Failed to delete thread.'
        );
      }
    } finally {
      releaseController(controller);
    }
  };

  const runDashboardForProviders = (
    promptText: string,
    targetProviders: ProviderId[],
    abortExistingAll: boolean
  ) => {
    if (!providers) return;
    if (abortExistingAll) {
      askAllAbortMapRef.current.forEach((c) => c.abort());
      askAllAbortMapRef.current.clear();
    }

    const signalsByProvider: Partial<Record<ProviderId, AbortSignal>> = {};
    targetProviders.forEach((id) => {
      if (!abortExistingAll) {
        askAllAbortMapRef.current.get(id)?.abort();
      }
      const controller = new AbortController();
      askAllAbortMapRef.current.set(id, controller);
      signalsByProvider[id] = controller.signal;
    });

    void api
      .askAllDashboard(
        {
          promptText,
          selectedProviders: targetProviders,
          providers,
          attachedMemoriesCount: attachedMemories.length,
          signalsByProvider,
        },
        (finishedId) => {
          const cardController = askAllAbortMapRef.current.get(finishedId);
          if (cardController?.signal.aborted) return;
          setDashboardAnswers((prev) =>
            prev.map((item) =>
              item.providerId === finishedId && item.status === 'Writing'
                ? {
                    ...item,
                    status: 'Done',
                    latencyLabel:
                      item.providerId === 'ollama'
                        ? 'local 2.9 s'
                        : 'sample 2.1 s',
                  }
                : item
            )
          );
        }
      )
      .then((nextAnswers) => {
        const activeAnswers = nextAnswers.filter(
          (a) => !signalsByProvider[a.providerId]?.aborted
        );
        if (activeAnswers.length === 0) return;
        setDashboardAnswers((prev) => {
          const updatedIds = new Set(activeAnswers.map((a) => a.providerId));
          const untouched = prev.filter(
            (item) => !updatedIds.has(item.providerId)
          );
          return [...activeAnswers, ...untouched];
        });
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      });
  };

  const handleAskAll = (
    promptText: string,
    selectedProviders: ProviderId[]
  ) => {
    runDashboardForProviders(promptText, selectedProviders, true);
  };

  const continueFromAnswer = (
    answer: { providerId: ProviderId; model: string; content: string },
    promptUsed: string
  ) => {
    const sourceKey = buildSourceKey(answer.providerId, promptUsed);
    const existing = threads.find((t) => t.sourceKey === sourceKey);
    if (existing) {
      setActiveThreadId(existing.id);
      onOpenChatView();
      return;
    }

    const shortTitle =
      promptUsed.length > 38 ? `${promptUsed.slice(0, 38)}...` : promptUsed;
    const controller = trackController();

    void api
      .createThread(
        {
          title: shortTitle,
          activeProviderId: answer.providerId,
          privacyMode:
            answer.providerId === 'ollama' ? 'local-only' : 'cloud-allowed',
          sourceKey,
          messages: [
            {
              id: `u-${crypto.randomUUID()}`,
              type: 'user',
              content: promptUsed,
              timestamp: 'Just now',
              createdAt: new Date().toISOString(),
            },
            {
              id: `a-${crypto.randomUUID()}`,
              type: 'assistant',
              providerId: answer.providerId,
              model: answer.model,
              pickedFromDashboard: true,
              content: answer.content,
              timestamp: 'Just now',
              createdAt: new Date().toISOString(),
            },
          ],
        },
        controller.signal
      )
      .then((newThread) => {
        if (controller.signal.aborted) return;
        setThreads((prev) => {
          const alreadyExists = prev.find((t) => t.sourceKey === sourceKey);
          if (alreadyExists) {
            setActiveThreadId(alreadyExists.id);
            return prev;
          }
          setActiveThreadId(newThread.id);
          return [newThread, ...prev];
        });
        onOpenChatView();
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      })
      .finally(() => releaseController(controller));
  };

  const handleSelectAndContinueFromDashboard = (answer: DashboardAnswer) => {
    const promptUsed = dashboardPrompt.trim() || initialDashboardPrompt;
    continueFromAnswer(answer, promptUsed);
  };

  const handleRunComparison = (
    promptText: string,
    selected: ProviderId[]
  ) => {
    if (!providers) return;
    const controller = trackController();
    void api
      .runComparison(
        {
          promptText,
          selected,
          providers,
          attachedMemoriesCount: attachedMemories.length,
          currentAnswers: comparisonAnswers,
        },
        controller.signal
      )
      .then((updated) => {
        if (controller.signal.aborted) return;
        setComparisonAnswers(updated);
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      })
      .finally(() => releaseController(controller));
  };

  const handleSelectAndContinueFromComparison = (answer: ComparisonAnswer) => {
    const promptUsed = comparisonPrompt.trim() || initialComparisonPrompt;
    continueFromAnswer(answer, promptUsed);
  };

  const handleSwitchChatModel = (newProviderId: ProviderId) => {
    if (!activeThread || !providers) return;
    const controller = trackController();
    const targetThreadId = activeThread.id;
    void api
      .switchThreadModel(
        {
          thread: activeThread,
          newProviderId,
          newProviderName: providers[newProviderId].name,
        },
        controller.signal
      )
      .then((notice) => {
        if (controller.signal.aborted) return;
        setThreads((prev) =>
          prev.map((t) =>
            t.id === targetThreadId
              ? {
                  ...t,
                  activeProviderId: newProviderId,
                  messages: [...t.messages, notice],
                }
              : t
          )
        );
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      })
      .finally(() => releaseController(controller));
  };

  const handleRetryDashboardCard = (providerId: ProviderId) => {
    const promptUsed = dashboardPrompt.trim() || initialDashboardPrompt;
    if (!promptUsed) return;
    runDashboardForProviders(promptUsed, [providerId], false);
  };

  const handleRetryComparisonCard = (providerId: ProviderId) => {
    const promptUsed = comparisonPrompt.trim() || initialComparisonPrompt;
    if (!promptUsed) return;
    handleRunComparison(promptUsed, [providerId]);
  };

  const handleSendChatMessage = async (content: string): Promise<boolean> => {
    const trimmed = content.trim();
    if (!activeThread || !providers || !trimmed || sendingRef.current) {
      return false;
    }

    const provider = providers[activeThread.activeProviderId];
    const targetThreadId = activeThread.id;
    const shouldAutoTitle =
      activeThread.title === 'New chat' &&
      !activeThread.messages.some(
        (m) => m.type === 'user' || m.type === 'assistant'
      );

    if (provider.requiresKey && !provider.hasKey) {
      setChatSendError({
        threadId: targetThreadId,
        content: trimmed,
        message: `Missing API key for ${provider.name}. Save an API key in API settings first.`,
      });
      return false;
    }

    sendingRef.current = true;
    setIsSendingChat(true);
    setChatSendError(null);

    const controller = trackController();
    let modelToUse = provider.selectedModel;

    try {
      if (!modelToUse) {
        const loaded = await onLoadProviderModels(provider.id);
        if (controller.signal.aborted) return false;
        if (!loaded.ok || !loaded.selectedModel) {
          setChatSendError({
            threadId: targetThreadId,
            content: trimmed,
            message:
              loaded.error ||
              `No chat model selected for ${provider.name}. Load models in API settings.`,
          });
          return false;
        }
        modelToUse = loaded.selectedModel;
      }

      const tempUserId = `temp-user-${crypto.randomUUID()}`;
      const tempAssistantId = `temp-assistant-${crypto.randomUUID()}`;
      const now = new Date().toISOString();

      const tempUserMessage: ChatMessage = {
        id: tempUserId,
        type: 'user',
        providerId: provider.id,
        model: modelToUse,
        content: trimmed,
        timestamp: 'Just now',
        createdAt: now,
      };
      const tempAssistantMessage: ChatMessage = {
        id: tempAssistantId,
        type: 'assistant',
        providerId: provider.id,
        model: modelToUse,
        status: 'streaming',
        content: '',
        timestamp: 'Just now',
        createdAt: now,
      };

      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? {
                ...t,
                messages: [
                  ...t.messages,
                  tempUserMessage,
                  tempAssistantMessage,
                ],
              }
            : t
        )
      );

      let completed = false;
      try {
        await api.streamChatMessage(
          {
            threadId: targetThreadId,
            providerId: provider.id,
            model: modelToUse,
            content: trimmed,
          },
          {
            onDelta: (delta) => {
              if (controller.signal.aborted) return;
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === targetThreadId
                    ? {
                        ...t,
                        messages: t.messages.map((m) =>
                          m.id === tempAssistantId
                            ? { ...m, content: m.content + delta }
                            : m
                        ),
                      }
                    : t
                )
              );
            },
            onDone: ({ memoryIds, userMessage, assistantMessage }) => {
              completed = true;
              const memoryLookup = new Map(
                memories.map((m) => [m.id, m.label || m.text])
              );
              const usedMemories =
                memoryIds.length > 0
                  ? memoryIds.map(
                      (id) => memoryLookup.get(String(id)) ?? `Memory #${id}`
                    )
                  : undefined;

              const finalAssistant: ChatMessage = {
                ...assistantMessage,
                usedMemories,
              };

              setThreads((prev) =>
                prev.map((t) =>
                  t.id === targetThreadId
                    ? {
                        ...t,
                        updatedAt: finalAssistant.timestamp,
                        messages: t.messages.flatMap((m) => {
                          if (m.id === tempUserId) return [userMessage];
                          if (m.id === tempAssistantId) return [finalAssistant];
                          return [m];
                        }),
                      }
                    : t
                )
              );

              if (shouldAutoTitle) {
                const autoTitle =
                  trimmed.length > 40
                    ? `${trimmed.slice(0, 40).trimEnd()}...`
                    : trimmed;
                void api
                  .renameThread(targetThreadId, autoTitle)
                  .then((renamed) => {
                    setThreads((prev) =>
                      prev.map((t) =>
                        t.id === targetThreadId
                          ? { ...t, title: renamed.title }
                          : t
                      )
                    );
                  })
                  .catch(() => {
                    // keep existing title if auto-rename fails
                  });
              }
            },
          },
          controller.signal
        );
        return completed;
      } catch (err) {
        if (!controller.signal.aborted) {
          setThreads((prev) =>
            prev.map((t) =>
              t.id === targetThreadId
                ? {
                    ...t,
                    messages: t.messages.filter(
                      (m) => m.id !== tempUserId && m.id !== tempAssistantId
                    ),
                  }
                : t
            )
          );
          const message =
            err instanceof Error ? err.message : 'Failed to send message.';
          setChatSendError({
            threadId: targetThreadId,
            content: trimmed,
            message,
          });
        }
        return false;
      }
    } finally {
      sendingRef.current = false;
      if (!controller.signal.aborted) {
        setIsSendingChat(false);
      }
      releaseController(controller);
    }
  };

  const handleRetryChatMessage = async (): Promise<boolean> => {
    if (!chatSendError) return false;
    const { content } = chatSendError;
    setChatSendError(null);
    return handleSendChatMessage(content);
  };

  const handleToggleChatPrivacyMode = () => {
    if (!activeThread) return;
    const targetThreadId = activeThread.id;
    const controller = trackController();
    void api
      .toggleThreadPrivacyMode(
        targetThreadId,
        activeThread.privacyMode,
        controller.signal
      )
      .then((nextMode) => {
        if (controller.signal.aborted) return;
        setThreads((prev) =>
          prev.map((t) =>
            t.id === targetThreadId ? { ...t, privacyMode: nextMode } : t
          )
        );
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      })
      .finally(() => releaseController(controller));
  };

  const applyCompareSelection = (
    chosenProviderId: ProviderId,
    messagesToAppend: ChatMessage[]
  ) => {
    if (!activeThread) return;
    const targetThreadId = activeThread.id;
    const controller = trackController();
    void api
      .appendCompareMessages(
        {
          threadId: targetThreadId,
          chosenProviderId,
          messages: messagesToAppend,
        },
        controller.signal
      )
      .then(() => {
        if (controller.signal.aborted) return;
        setThreads((prev) =>
          prev.map((t) =>
            t.id === targetThreadId
              ? {
                  ...t,
                  activeProviderId: chosenProviderId,
                  messages: [...t.messages, ...messagesToAppend],
                }
              : t
          )
        );
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      })
      .finally(() => releaseController(controller));
  };

  return {
    threads,
    threadsLoaded,
    threadsError,
    reloadThreads,
    refreshThreadMessages,
    handleCreateEmptyThread,
    handleRenameThread,
    handleDeleteThread,
    activeThreadId,
    setActiveThreadId,
    activeThread,
    dashboardPrompt,
    setDashboardPrompt,
    dashboardAnswers,
    comparisonPrompt,
    setComparisonPrompt,
    comparisonAnswers,
    handleAskAll,
    handleRetryDashboardCard,
    handleSelectAndContinueFromDashboard,
    handleRunComparison,
    handleRetryComparisonCard,
    handleSelectAndContinueFromComparison,
    handleSwitchChatModel,
    handleSendChatMessage,
    handleRetryChatMessage,
    isSendingChat,
    chatError:
      chatSendError && activeThread && chatSendError.threadId === activeThread.id
        ? chatSendError.message
        : null,
    handleToggleChatPrivacyMode,
    applyCompareSelection,
  };
}
