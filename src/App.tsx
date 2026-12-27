import React, { useEffect, useRef, useState } from 'react';
import { ApiKeyDialog } from './components/ApiKeyDialog';
import { ApiSettingsView } from './components/ApiSettingsView';
import { ChatCompareDrawer } from './components/ChatCompareDrawer';
import { ChatCompareView } from './components/ChatCompareView';
import { ChatView } from './components/ChatView';
import { ComparisonView } from './components/ComparisonView';
import { DashboardView } from './components/DashboardView';
import { LocalMemoryView } from './components/LocalMemoryView';
import { PrivacyRoutingView } from './components/PrivacyRoutingView';
import { SettingsInfoModal } from './components/SettingsInfoModal';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import {
  INITIAL_COMPARISON_ANSWERS,
  INITIAL_COMPARISON_PROMPT,
  INITIAL_DASHBOARD_ANSWERS,
  INITIAL_DASHBOARD_PROMPT,
  INITIAL_MEMORIES,
  INITIAL_PROVIDERS,
  INITIAL_THREADS,
} from './data/mockData';
import {
  AlternativeAnswer,
  AppView,
  ChatMessage,
  ChatThread,
  CompareResultEntry,
  CompareRound,
  ComparisonAnswer,
  DashboardAnswer,
  MemoryItem,
  PrivacyLevel,
  ProviderConfig,
  ProviderId,
  SettingsSubSection,
} from './types';

function buildMockCompareAnswer(
  provider: ProviderConfig,
  question: string,
  includeContext: boolean,
  thread: ChatThread,
  attachedMemories: MemoryItem[]
): string {
  const cleanQ = question.trim();
  const msgCount = thread.messages.filter(
    (m) => m.type === 'user' || m.type === 'assistant'
  ).length;
  const contextNote = includeContext
    ? `using ${msgCount} prior messages and ${attachedMemories.length} shared memories`
    : 'without chat history or shared memory';

  switch (provider.id) {
    case 'gemini':
      return `Structured approach (${contextNote}): For "${cleanQ}", keep local SQLite tables normalized (threads, messages, memories) and filter each memory entry by privacy_level before constructing the prompt payload sent to Gemini.`;
    case 'groq':
      return `Fast concise answer (${contextNote}): Treat SQLite as the single source of truth for "${cleanQ}". Rehydrate the last few turns plus matching memory tags on every request so switching between Groq and other models stays seamless.`;
    case 'mistral':
      return `Modular design (${contextNote}): Store message provenance alongside content for "${cleanQ}". Keeping threads, messages, and privacy-tagged memories decoupled lets Mistral pick up any conversation with zero context loss.`;
    case 'openrouter':
      return `Unified gateway view (${contextNote}): Route "${cleanQ}" through a standard OpenAI-compatible client adapter, swapping only base URL, vault key, and model slug while preserving identical memory retrieval.`;
    case 'nvidia':
      return `Deterministic pipeline (${contextNote}): Run local keyword and vector retrieval first for "${cleanQ}", rank relevant memory rows, and attach only policy-approved facts to the Nemotron request.`;
    case 'ollama':
      return `100% offline local response (${contextNote}): Running locally on localhost:11434, Ollama evaluates "${cleanQ}" against your complete local SQLite store—including local-only drafts—without any outbound network traffic.`;
  }
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('contextbridge-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore storage errors
    }
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('contextbridge-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [providers, setProviders] =
    useState<Record<ProviderId, ProviderConfig>>(INITIAL_PROVIDERS);
  const [memories, setMemories] = useState<MemoryItem[]>(INITIAL_MEMORIES);
  const [threads, setThreads] = useState<ChatThread[]>(INITIAL_THREADS);
  const [activeThreadId, setActiveThreadId] = useState<string>(
    INITIAL_THREADS[0].id
  );

  const [dashboardPrompt, setDashboardPrompt] = useState(
    INITIAL_DASHBOARD_PROMPT
  );
  const [dashboardAnswers, setDashboardAnswers] = useState<DashboardAnswer[]>(
    INITIAL_DASHBOARD_ANSWERS
  );

  const [comparisonPrompt, setComparisonPrompt] = useState(
    INITIAL_COMPARISON_PROMPT
  );
  const [comparisonAnswers, setComparisonAnswers] = useState<
    ComparisonAnswer[]
  >(INITIAL_COMPARISON_ANSWERS);

  const [apiKeysDialogOpen, setApiKeysDialogOpen] = useState(false);
  const [apiKeyDialogProvider, setApiKeyDialogProvider] =
    useState<ProviderId>('nvidia');
  const [settingsInfoSection, setSettingsInfoSection] = useState<
    Exclude<SettingsSubSection, 'api-keys' | 'privacy'> | null
  >(null);

  // Multi-round Compare Flow State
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
  const [, setSavedAlternativesByMessageId] = useState<
    Record<string, AlternativeAnswer[]>
  >({});

  const compareButtonRef = useRef<HTMLButtonElement>(null);
  const compareTimersRef = useRef<number[]>([]);

  const clearCompareTimers = () => {
    compareTimersRef.current.forEach((t) => window.clearTimeout(t));
    compareTimersRef.current = [];
  };

  useEffect(() => {
    return () => clearCompareTimers();
  }, []);

  const isAnyModelRunning = rounds.some((round) =>
    Object.values(round.results).some(
      (entry) => entry?.status === 'loading' || entry?.status === 'streaming'
    )
  );

  const activeThread =
    threads.find((t) => t.id === activeThreadId) ?? threads[0];
  const activeProvider = activeThread.activeProviderId;
  const threadMessages = activeThread.messages;
  const attachedMemories = memories.filter((m) => m.attached);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleSelectThread = (threadId: string) => {
    clearCompareTimers();
    setActiveThreadId(threadId);
    setIsComparisonViewOpen(false);
    setIsComparePanelOpen(false);
    setActiveView('chat');
  };

  const handleSelectView = (view: AppView) => {
    clearCompareTimers();
    setIsComparisonViewOpen(false);
    setIsComparePanelOpen(false);
    setActiveView(view);
  };

  const handleNewChat = () => {
    clearCompareTimers();
    setIsComparisonViewOpen(false);
    setIsComparePanelOpen(false);
    setDashboardPrompt('');
    setActiveView('dashboard');
  };

  const handleAskAll = (
    promptText: string,
    selectedProviders: ProviderId[]
  ) => {
    const simulatedCopy: Record<ProviderId, string> = {
      gemini: `For "${promptText}", retrieve approved local memories first, inject only non-restricted facts, and return concise structured guidance.`,
      groq: `Answering "${promptText}" at low latency using ${attachedMemories.length} attached memory items from your local SQLite store.`,
      mistral: `Thread state and ${attachedMemories.length} memory entries remain local; only this request payload is dispatched to Mistral.`,
      openrouter: `Using unified OpenAI-compatible routing for "${promptText}" with shared memory context attached.`,
      nvidia: `Evaluated "${promptText}" against local project preferences with zero cross-provider leakage.`,
      ollama: `Running 100% locally on this PC for "${promptText}". Full local memory store is accessible offline.`,
    };

    const nextAnswers: DashboardAnswer[] = selectedProviders.map((id, idx) => ({
      providerId: id,
      model:
        providers[id].selectedModel ||
        providers[id].availableModels[0] ||
        'default',
      status: idx >= selectedProviders.length - 2 ? 'Writing' : 'Done',
      latencyLabel:
        id === 'ollama'
          ? 'local, still writing'
          : `sample ${(0.8 + idx * 0.4).toFixed(1)} s`,
      content: simulatedCopy[id],
    }));

    setDashboardAnswers((prev) => {
      const untouched = prev.filter(
        (item) => !selectedProviders.includes(item.providerId)
      );
      return [...nextAnswers, ...untouched];
    });

    window.setTimeout(() => {
      setDashboardAnswers((prev) =>
        prev.map((item) =>
          item.status === 'Writing'
            ? {
                ...item,
                status: 'Done',
                latencyLabel:
                  item.providerId === 'ollama' ? 'local 2.9 s' : 'sample 2.1 s',
              }
            : item
        )
      );
    }, 900);
  };

  const handleSelectAndContinueFromDashboard = (answer: DashboardAnswer) => {
    const promptUsed = dashboardPrompt.trim() || INITIAL_DASHBOARD_PROMPT;
    const shortTitle =
      promptUsed.length > 38 ? `${promptUsed.slice(0, 38)}...` : promptUsed;

    const newThreadId = `thread-${Date.now()}`;
    const newThread: ChatThread = {
      id: newThreadId,
      title: shortTitle,
      activeProviderId: answer.providerId,
      privacyMode:
        answer.providerId === 'ollama' ? 'local-only' : 'cloud-allowed',
      updatedAt: 'Just now',
      messages: [
        {
          id: `u-${Date.now()}`,
          type: 'user',
          content: promptUsed,
          timestamp: 'Just now',
        },
        {
          id: `a-${Date.now() + 1}`,
          type: 'assistant',
          providerId: answer.providerId,
          model: answer.model,
          pickedFromDashboard: true,
          content: answer.content,
          usedMemories: attachedMemories.map((m) => m.label),
          timestamp: 'Just now',
        },
      ],
    };

    setThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(newThreadId);
    setActiveView('chat');
  };

  const handleRunComparison = (
    promptText: string,
    selected: ProviderId[]
  ) => {
    setComparisonAnswers((prev) =>
      prev.map((item) => {
        if (!selected.includes(item.providerId)) return item;
        const p = providers[item.providerId];
        return {
          ...item,
          model: p.selectedModel || item.model,
          content:
            item.providerId === 'ollama'
              ? `Offline analysis for "${promptText}": all ${attachedMemories.length} local memories stay pinned to this workstation with zero network calls.`
              : `${p.name} evaluation for "${promptText}": applied ${attachedMemories.length} approved memory entries under read-only local-first policy.`,
        };
      })
    );
  };

  const handleSelectAndContinueFromComparison = (answer: ComparisonAnswer) => {
    const promptUsed = comparisonPrompt.trim() || INITIAL_COMPARISON_PROMPT;
    const shortTitle =
      promptUsed.length > 38 ? `${promptUsed.slice(0, 38)}...` : promptUsed;

    const newThreadId = `thread-${Date.now()}`;
    const newThread: ChatThread = {
      id: newThreadId,
      title: shortTitle,
      activeProviderId: answer.providerId,
      privacyMode:
        answer.providerId === 'ollama' ? 'local-only' : 'cloud-allowed',
      updatedAt: 'Just now',
      messages: [
        {
          id: `u-${Date.now()}`,
          type: 'user',
          content: promptUsed,
          timestamp: 'Just now',
        },
        {
          id: `a-${Date.now() + 1}`,
          type: 'assistant',
          providerId: answer.providerId,
          model: answer.model,
          pickedFromDashboard: true,
          content: answer.content,
          usedMemories: attachedMemories.map((m) => m.label),
          timestamp: 'Just now',
        },
      ],
    };

    setThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(newThreadId);
    setActiveView('chat');
  };

  const handleSwitchChatModel = (newProviderId: ProviderId) => {
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== activeThreadId) return t;
        const chatMsgCount = t.messages.filter(
          (m) => m.type === 'user' || m.type === 'assistant'
        ).length;
        const notice: ChatMessage = {
          id: `switch-${Date.now()}`,
          type: 'switch-notice',
          providerId: newProviderId,
          carriedMessagesCount: chatMsgCount,
          carriedMemoriesCount: attachedMemories.length,
          content: `Switched to ${providers[newProviderId].name}: ${chatMsgCount} messages and ${attachedMemories.length} memories carried over`,
          timestamp: 'Just now',
        };
        return {
          ...t,
          activeProviderId: newProviderId,
          messages: [...t.messages, notice],
        };
      })
    );
  };

  const handleSendChatMessage = (content: string) => {
    const provider = providers[activeProvider];
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      type: 'user',
      content,
      timestamp: 'Just now',
    };

    const replyMsg: ChatMessage = {
      id: `assistant-${Date.now() + 1}`,
      type: 'assistant',
      providerId: provider.id,
      model:
        provider.selectedModel ||
        provider.availableModels[0] ||
        'default-model',
      content:
        activeThread.privacyMode === 'local-only' && !provider.isLocal
          ? `Privacy mode is set to local-only. Switch to Ollama or allow cloud routing to send "${content}" to ${provider.name}.`
          : `Processed "${content}" using ${provider.name} (${
              provider.selectedModel || provider.availableModels[0]
            }) with ${attachedMemories.length} shared memories carried across the thread.`,
      usedMemories: attachedMemories.map((m) => m.label),
      timestamp: 'Just now',
    };

    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThreadId
          ? { ...t, messages: [...t.messages, userMsg, replyMsg] }
          : t
      )
    );
  };

  const handleToggleChatPrivacyMode = () => {
    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThreadId
          ? {
              ...t,
              privacyMode:
                t.privacyMode === 'cloud-allowed'
                  ? 'local-only'
                  : 'cloud-allowed',
            }
          : t
      )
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

  const streamRoundProvider = (
    roundId: number,
    providerId: ProviderId,
    fullText: string,
    wordDelayMs: number
  ) => {
    const words = fullText.split(' ');
    let cursor = 0;

    const tick = () => {
      cursor = Math.min(
        words.length,
        cursor + (providerId === 'ollama' ? 2 : 3)
      );
      const slice = words.slice(0, cursor).join(' ');
      const finished = cursor >= words.length;

      setRounds((prev) =>
        prev.map((round) => {
          if (round.id !== roundId) return round;
          const existing = round.results[providerId];
          if (!existing) return round;
          return {
            ...round,
            results: {
              ...round.results,
              [providerId]: {
                ...existing,
                status: finished ? 'done' : 'streaming',
                text: slice,
              },
            },
          };
        })
      );

      if (!finished) {
        const id = window.setTimeout(tick, wordDelayMs);
        compareTimersRef.current.push(id);
      }
    };

    tick();
  };

  const launchRoundStreams = (
    roundId: number,
    modelsToRun: ProviderId[],
    resultsMap: Partial<Record<ProviderId, CompareResultEntry>>
  ) => {
    const nonOllama = modelsToRun.filter((id) => id !== 'ollama');
    const errorCandidateId: ProviderId | null = modelsToRun.includes(
      'openrouter'
    )
      ? 'openrouter'
      : nonOllama.length >= 2
        ? nonOllama[nonOllama.length - 1]
        : null;

    const baseStartDelay: Record<ProviderId, number> = {
      groq: 320,
      gemini: 580,
      mistral: 840,
      openrouter: 960,
      nvidia: 1120,
      ollama: 1650,
    };

    modelsToRun.forEach((id, index) => {
      const entry = resultsMap[id];
      if (!entry) return;
      const startDelay = (baseStartDelay[id] ?? 600) + index * 140;

      if (id === errorCandidateId) {
        const errTimer = window.setTimeout(() => {
          setRounds((prev) =>
            prev.map((round) => {
              if (round.id !== roundId) return round;
              const cur = round.results[id];
              if (!cur) return round;
              return {
                ...round,
                results: {
                  ...round.results,
                  [id]: {
                    ...cur,
                    status: 'error',
                    errorMessage: 'Rate limit reached',
                  },
                },
              };
            })
          );
        }, startDelay);
        compareTimersRef.current.push(errTimer);
        return;
      }

      const wordDelay = id === 'ollama' ? 135 : 70;
      const streamTimer = window.setTimeout(() => {
        streamRoundProvider(roundId, id, entry.fullText, wordDelay);
      }, startDelay);
      compareTimersRef.current.push(streamTimer);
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
    clearCompareTimers();
    const initialModels: ProviderId[] = [activeProvider, ...selectedIds];
    setSelectedCompareProviders(selectedIds);
    setComparisonModels(initialModels);
    setCompareIncludeContext(includeContext);
    setComposerText('');
    setIsComparePanelOpen(false);

    const currentProv = providers[activeProvider];
    const lastUserMsg = [...threadMessages]
      .reverse()
      .find((m) => m.type === 'user');
    const currentAssistant = [...threadMessages]
      .reverse()
      .find(
        (m) => m.type === 'assistant' && m.providerId === activeProvider
      );

    const reuseCurrent =
      Boolean(currentAssistant) &&
      question.trim() === (lastUserMsg?.content ?? '').trim();

    const currentFullText = reuseCurrent
      ? currentAssistant!.content
      : buildMockCompareAnswer(
          currentProv,
          question,
          includeContext,
          activeThread,
          attachedMemories
        );

    const roundId = Date.now();
    const initialResults: Partial<Record<ProviderId, CompareResultEntry>> = {
      [activeProvider]: {
        providerId: activeProvider,
        model:
          currentProv.selectedModel ||
          currentProv.availableModels[0] ||
          'default',
        isCurrent: true,
        status: 'done',
        text: currentFullText,
        fullText: currentFullText,
      },
    };

    selectedIds.forEach((id) => {
      const p = providers[id];
      const fullText = buildMockCompareAnswer(
        p,
        question,
        includeContext,
        activeThread,
        attachedMemories
      );
      initialResults[id] = {
        providerId: id,
        model: p.selectedModel || p.availableModels[0] || 'chosen from /models',
        isCurrent: false,
        status: 'loading',
        text: '',
        fullText,
      };
    });

    const firstRound: CompareRound = {
      id: roundId,
      prompt: question,
      includeContext,
      results: initialResults,
    };

    setRounds([firstRound]);
    setActiveRoundIndex(0);
    setIsComparisonViewOpen(true);

    launchRoundStreams(roundId, selectedIds, initialResults);
  };

  const handleSendNewRound = (promptText: string) => {
    clearCompareTimers();
    const roundId = Date.now();
    const resultsMap: Partial<Record<ProviderId, CompareResultEntry>> = {};

    comparisonModels.forEach((id) => {
      const p = providers[id];
      const fullText = buildMockCompareAnswer(
        p,
        promptText,
        compareIncludeContext,
        activeThread,
        attachedMemories
      );
      resultsMap[id] = {
        providerId: id,
        model: p.selectedModel || p.availableModels[0] || 'chosen from /models',
        isCurrent: id === activeProvider,
        status: 'loading',
        text: '',
        fullText,
      };
    });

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

    launchRoundStreams(roundId, comparisonModels, resultsMap);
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
    if (comparisonModels.includes(providerId)) return;
    setComparisonModels((prev) => [...prev, providerId]);

    const latestIndex = rounds.length - 1;
    const latestRound = rounds[latestIndex];
    if (!latestRound) return;

    const p = providers[providerId];
    const fullText = buildMockCompareAnswer(
      p,
      latestRound.prompt,
      latestRound.includeContext,
      activeThread,
      attachedMemories
    );

    const newEntry: CompareResultEntry = {
      providerId,
      model: p.selectedModel || p.availableModels[0] || 'chosen from /models',
      isCurrent: providerId === activeProvider,
      status: 'loading',
      text: '',
      fullText,
    };

    setRounds((prev) =>
      prev.map((r, idx) =>
        idx === latestIndex
          ? { ...r, results: { ...r.results, [providerId]: newEntry } }
          : r
      )
    );
    setActiveRoundIndex(latestIndex);

    const wordDelay = providerId === 'ollama' ? 135 : 70;
    const timer = window.setTimeout(() => {
      streamRoundProvider(latestRound.id, providerId, fullText, wordDelay);
    }, 450);
    compareTimersRef.current.push(timer);
  };

  const handleRetryCompareColumn = (
    roundIndex: number,
    providerId: ProviderId
  ) => {
    const targetRound = rounds[roundIndex];
    const entry = targetRound?.results[providerId];
    if (!targetRound || !entry) return;

    setRounds((prev) =>
      prev.map((round, idx) =>
        idx === roundIndex
          ? {
              ...round,
              results: {
                ...round.results,
                [providerId]: {
                  ...entry,
                  status: 'loading',
                  text: '',
                  errorMessage: undefined,
                },
              },
            }
          : round
      )
    );

    const wordDelay = providerId === 'ollama' ? 135 : 70;
    const retryTimer = window.setTimeout(() => {
      streamRoundProvider(targetRound.id, providerId, entry.fullText, wordDelay);
    }, 450);
    compareTimersRef.current.push(retryTimer);
  };

  const handleBackToChatFromCompare = () => {
    clearCompareTimers();
    setIsComparisonViewOpen(false);
    window.requestAnimationFrame(() => {
      compareButtonRef.current?.focus();
    });
  };

  const handlePickCompareAnswer = (chosenProviderId: ProviderId) => {
    clearCompareTimers();

    const lastUserMsg = [...threadMessages]
      .reverse()
      .find((m) => m.type === 'user');
    const isSingleUnchangedCurrent =
      rounds.length === 1 &&
      chosenProviderId === activeProvider &&
      rounds[0]?.prompt.trim() === (lastUserMsg?.content ?? '').trim();

    // Clicking "Select & continue" on the "Current" column (single unchanged round) returns to chat without changing model
    if (isSingleUnchangedCurrent) {
      setIsComparisonViewOpen(false);
      window.requestAnimationFrame(() => {
        compareButtonRef.current?.focus();
      });
      return;
    }

    const chosenProv = providers[chosenProviderId];
    const isSwitchingModel = chosenProviderId !== activeProvider;
    const addedAlternatives: Record<string, AlternativeAnswer[]> = {};
    const messagesToAppend: ChatMessage[] = [];

    if (isSwitchingModel) {
      messagesToAppend.push({
        id: `switch-${Date.now()}`,
        type: 'switch-notice',
        providerId: chosenProviderId,
        content: `Switched to ${chosenProv.name}: messages and memory carried over`,
        timestamp: 'Just now',
      });
    }

    rounds.forEach((round, rIdx) => {
      const chosenEntry = round.results[chosenProviderId];
      if (!chosenEntry) return;

      const userMsgId = `compare-u-${round.id}-${rIdx}`;
      const assistantMsgId = `compare-a-${round.id}-${rIdx}`;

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

      addedAlternatives[assistantMsgId] = alternatives;

      messagesToAppend.push({
        id: userMsgId,
        type: 'user',
        content: round.prompt,
        timestamp: 'Just now',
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
      });
    });

    setSavedAlternativesByMessageId((prev) => ({
      ...prev,
      ...addedAlternatives,
    }));

    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThreadId
          ? {
              ...t,
              activeProviderId: chosenProviderId,
              messages: [...t.messages, ...messagesToAppend],
            }
          : t
      )
    );

    setIsComparisonViewOpen(false);
  };

  const handleOpenAddKeyForProvider = (providerId: ProviderId) => {
    setApiKeyDialogProvider(providerId);
    setApiKeysDialogOpen(true);
  };

  const handleUpdateProvider = (
    id: ProviderId,
    patch: Partial<ProviderConfig>
  ) => {
    setProviders((prev) => ({
      ...prev,
      [id]: { ...prev[id], ...patch },
    }));
  };

  const handleLoadModels = (id: ProviderId) => {
    setProviders((prev) => {
      const current = prev[id];
      return {
        ...prev,
        [id]: {
          ...current,
          modelsLoaded: true,
          selectedModel:
            current.selectedModel || current.availableModels[0] || '',
        },
      };
    });
  };

  const handleTestProvider = (id: ProviderId): Promise<boolean> => {
    return new Promise((resolve) => {
      window.setTimeout(() => {
        const p = providers[id];
        const ok = !p.requiresKey || Boolean(p.apiKey.trim());
        if (ok && p.requiresKey) {
          handleUpdateProvider(id, { status: 'connected' });
        }
        resolve(ok);
      }, 450);
    });
  };

  const handleAddMemory = (
    label: string,
    text: string,
    category: MemoryItem['category'],
    privacyLevel: PrivacyLevel
  ) => {
    const newItem: MemoryItem = {
      id: `mem-${Date.now()}`,
      label,
      text,
      category,
      privacyLevel,
      sourceThread: activeThread.title,
      updatedAt: 'Just now',
      attached: true,
    };
    setMemories((prev) => [newItem, ...prev]);
  };

  const handleToggleMemoryAttach = (id: string) => {
    setMemories((prev) =>
      prev.map((m) => (m.id === id ? { ...m, attached: !m.attached } : m))
    );
  };

  const handleChangeMemoryPrivacy = (id: string, level: PrivacyLevel) => {
    setMemories((prev) =>
      prev.map((m) => (m.id === id ? { ...m, privacyLevel: level } : m))
    );
  };

  const handleDeleteMemory = (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
  };

  const handleOpenSettingsSection = (section: SettingsSubSection) => {
    if (section === 'api-keys') {
      setApiKeysDialogOpen(true);
    } else if (section === 'privacy') {
      handleSelectView('privacy');
    } else {
      setSettingsInfoSection(section);
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        threads={threads}
        activeThreadId={activeThreadId}
        onSelectThread={handleSelectThread}
        onNewChat={handleNewChat}
        providers={providers}
        onOpenSettingsSection={handleOpenSettingsSection}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col h-full">
        <TopBar
          activeView={activeView}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          activeThread={activeThread}
          providers={providers}
          attachedMemoriesCount={attachedMemories.length}
          onSwitchChatModel={handleSwitchChatModel}
          onCompareFromChat={handleCompareFromChat}
          onOpenApiKeysModal={() => setApiKeysDialogOpen(true)}
          compareButtonRef={compareButtonRef}
        />

        <main className="flex-1 min-h-0 overflow-y-auto">
          {activeView === 'dashboard' && (
            <DashboardView
              prompt={dashboardPrompt}
              onPromptChange={setDashboardPrompt}
              answers={dashboardAnswers}
              providers={providers}
              attachedMemoriesCount={attachedMemories.length}
              onAskAll={handleAskAll}
              onSelectAndContinue={handleSelectAndContinueFromDashboard}
              onOpenMemoryView={() => handleSelectView('memory')}
            />
          )}

          {activeView === 'chat' &&
            (isComparisonViewOpen && rounds.length > 0 ? (
              <ChatCompareView
                activeProviderId={activeProvider}
                comparisonModels={comparisonModels}
                rounds={rounds}
                activeRoundIndex={activeRoundIndex}
                isAnyModelRunning={isAnyModelRunning}
                composerText={composerText}
                includeContext={compareIncludeContext}
                providers={providers}
                attachedMemories={attachedMemories}
                onComposerTextChange={setComposerText}
                onToggleIncludeContext={() =>
                  setCompareIncludeContext((prev) => !prev)
                }
                onSendNewRound={handleSendNewRound}
                onStopRunning={handleStopRunning}
                onSelectRoundIndex={setActiveRoundIndex}
                onRemoveModel={handleRemoveCompareModel}
                onAddModel={handleAddCompareModel}
                onOpenAddKey={handleOpenAddKeyForProvider}
                onRetryColumn={handleRetryCompareColumn}
                onBackToChat={handleBackToChatFromCompare}
                onSelectAndContinue={handlePickCompareAnswer}
              />
            ) : (
              <ChatView
                thread={activeThread}
                providers={providers}
                onSendMessage={handleSendChatMessage}
                onTogglePrivacyMode={handleToggleChatPrivacyMode}
              />
            ))}

          {activeView === 'comparison' && (
            <ComparisonView
              prompt={comparisonPrompt}
              onPromptChange={setComparisonPrompt}
              answers={comparisonAnswers}
              providers={providers}
              memories={memories}
              onRunComparison={handleRunComparison}
              onSelectAndContinue={handleSelectAndContinueFromComparison}
            />
          )}

          {activeView === 'memory' && (
            <LocalMemoryView
              memories={memories}
              onAddMemory={handleAddMemory}
              onToggleAttach={handleToggleMemoryAttach}
              onChangePrivacy={handleChangeMemoryPrivacy}
              onDeleteMemory={handleDeleteMemory}
            />
          )}

          {activeView === 'privacy' && <PrivacyRoutingView />}

          {activeView === 'api-settings' && (
            <ApiSettingsView
              providers={providers}
              onUpdateProvider={handleUpdateProvider}
              onLoadModels={handleLoadModels}
              onTestProvider={handleTestProvider}
            />
          )}
        </main>
      </div>

      <ChatCompareDrawer
        open={isComparePanelOpen}
        suspendEscape={apiKeysDialogOpen}
        thread={activeThread}
        providers={providers}
        attachedMemories={attachedMemories}
        selectedProviders={selectedCompareProviders}
        onChangeSelectedProviders={setSelectedCompareProviders}
        onClose={handleCloseComparePanel}
        onOpenAddKey={handleOpenAddKeyForProvider}
        onStartComparison={handleStartComparison}
      />

      <ApiKeyDialog
        open={apiKeysDialogOpen}
        initialProviderId={apiKeyDialogProvider}
        providers={providers}
        onClose={() => setApiKeysDialogOpen(false)}
        onUpdateProvider={handleUpdateProvider}
        onLoadModels={handleLoadModels}
        onTestProvider={handleTestProvider}
      />

      <SettingsInfoModal
        section={settingsInfoSection}
        theme={theme}
        onSetTheme={setTheme}
        onClose={() => setSettingsInfoSection(null)}
      />
    </div>
  );
}
