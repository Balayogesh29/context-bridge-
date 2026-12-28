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
  ApiTestStatus,
  ChatMessage,
  ChatThread,
  CompareResultEntry,
  ComparisonAnswer,
  DashboardAnswer,
  MemoryItem,
  MockErrorKind,
  PrivacyLevel,
  PrivacySettings,
  ProviderConfig,
  ProviderId,
} from './types';

export { PROVIDER_ORDER } from './types';

// Dev-only mock error toggle for testing every loading/error state in the UI.
let devMockErrorKind: MockErrorKind = 'none';

export function getDevMockError(): MockErrorKind {
  return devMockErrorKind;
}

export function setDevMockError(kind: MockErrorKind): void {
  devMockErrorKind = kind;
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  (
    window as Window & {
      __contextbridgeMockError?: {
        get: () => MockErrorKind;
        set: (kind: MockErrorKind) => void;
      };
    }
  ).__contextbridgeMockError = {
    get: getDevMockError,
    set: setDevMockError,
  };
}

const MOCK_ERROR_MESSAGES: Record<Exclude<MockErrorKind, 'none'>, string> = {
  'missing-key': 'Missing API key. Add one in API settings.',
  'rate-limit': 'Rate limit reached (429). Wait a moment and retry.',
  timeout: 'Request timed out. Check your connection and retry.',
  'ollama-offline': 'Ollama is not running on localhost:11434.',
  'model-not-found': 'Selected model not found on provider.',
  'invalid-key': 'Invalid API key (401). Check your key in settings.',
  'network-timeout': 'Network error or request timed out.',
};

function getMockErrorMessage(kind: MockErrorKind): string | undefined {
  if (kind === 'none') return undefined;
  return MOCK_ERROR_MESSAGES[kind];
}

function shouldTriggerMockError(
  provider: ProviderConfig,
  kind: MockErrorKind
): string | undefined {
  if (kind === 'none') return undefined;
  if (kind === 'ollama-offline') {
    return provider.isLocal ? MOCK_ERROR_MESSAGES['ollama-offline'] : undefined;
  }
  if (kind === 'missing-key' && !provider.requiresKey) {
    return undefined;
  }
  return MOCK_ERROR_MESSAGES[kind];
}

export function hasUsableKey(provider: ProviderConfig): boolean {
  if (!provider.requiresKey) return true;
  return provider.hasKey && provider.status !== 'add-key';
}

function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

function cloneProviders(
  source: Record<ProviderId, ProviderConfig>
): Record<ProviderId, ProviderConfig> {
  const copy = {} as Record<ProviderId, ProviderConfig>;
  (Object.keys(source) as ProviderId[]).forEach((key) => {
    copy[key] = {
      ...source[key],
      availableModels: [...source[key].availableModels],
    };
  });
  return copy;
}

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

// --- Threads & Messages ---

export async function getThreads(
  signal?: AbortSignal
): Promise<ChatThread[]> {
  throwIfAborted(signal);
  return INITIAL_THREADS.map((t) => ({
    ...t,
    messages: t.messages.map((m) => ({ ...m })),
  }));
}

export async function createThread(
  params: {
    title: string;
    activeProviderId: ProviderId;
    privacyMode: 'cloud-allowed' | 'local-only';
    messages: ChatMessage[];
    sourceKey?: string;
  },
  signal?: AbortSignal
): Promise<ChatThread> {
  throwIfAborted(signal);
  const now = new Date().toISOString();
  return {
    id: `thread-${crypto.randomUUID()}`,
    title: params.title,
    activeProviderId: params.activeProviderId,
    privacyMode: params.privacyMode,
    updatedAt: 'Just now',
    createdAt: now,
    messages: params.messages,
    sourceKey: params.sourceKey,
  };
}

export async function sendChatMessage(
  params: {
    thread: ChatThread;
    content: string;
    provider: ProviderConfig;
    attachedMemories: MemoryItem[];
  },
  signal?: AbortSignal
): Promise<{ userMessage: ChatMessage; assistantMessage: ChatMessage }> {
  throwIfAborted(signal);
  const { thread, content, provider, attachedMemories } = params;

  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, 350);
    signal?.addEventListener('abort', onAbort, { once: true });
  });

  const forcedError = shouldTriggerMockError(provider, devMockErrorKind);
  if (forcedError) {
    throw new Error(forcedError);
  }

  const now = new Date().toISOString();
  const userMessage: ChatMessage = {
    id: `user-${crypto.randomUUID()}`,
    type: 'user',
    content,
    timestamp: 'Just now',
    createdAt: now,
  };

  const assistantMessage: ChatMessage = {
    id: `assistant-${crypto.randomUUID()}`,
    type: 'assistant',
    providerId: provider.id,
    model:
      provider.selectedModel || provider.availableModels[0] || 'default-model',
    status: 'done',
    content:
      thread.privacyMode === 'local-only' && !provider.isLocal
        ? `Privacy mode is set to local-only. Switch to Ollama or allow cloud routing to send "${content}" to ${provider.name}.`
        : `Processed "${content}" using ${provider.name} (${
            provider.selectedModel || provider.availableModels[0]
          }) with ${attachedMemories.length} shared memories carried across the thread.`,
    usedMemories: attachedMemories.map((m) => m.label),
    timestamp: 'Just now',
    createdAt: now,
  };

  return { userMessage, assistantMessage };
}

export async function switchThreadModel(
  params: {
    thread: ChatThread;
    newProviderId: ProviderId;
    newProviderName: string;
    attachedMemoriesCount: number;
  },
  signal?: AbortSignal
): Promise<ChatMessage> {
  throwIfAborted(signal);
  const chatMsgCount = params.thread.messages.filter(
    (m) => m.type === 'user' || m.type === 'assistant'
  ).length;
  return {
    id: `switch-${crypto.randomUUID()}`,
    type: 'switch-notice',
    providerId: params.newProviderId,
    carriedMessagesCount: chatMsgCount,
    carriedMemoriesCount: params.attachedMemoriesCount,
    content: `Switched to ${params.newProviderName}: ${chatMsgCount} messages and ${params.attachedMemoriesCount} memories carried over`,
    timestamp: 'Just now',
    createdAt: new Date().toISOString(),
  };
}

export async function toggleThreadPrivacyMode(
  _threadId: string,
  currentMode: 'cloud-allowed' | 'local-only',
  signal?: AbortSignal
): Promise<'cloud-allowed' | 'local-only'> {
  throwIfAborted(signal);
  return currentMode === 'cloud-allowed' ? 'local-only' : 'cloud-allowed';
}

export async function appendCompareMessages(
  params: {
    threadId: string;
    chosenProviderId: ProviderId;
    messages: ChatMessage[];
  },
  signal?: AbortSignal
): Promise<void> {
  throwIfAborted(signal);
  void params;
}

// --- Memories ---

export async function getMemories(
  signal?: AbortSignal
): Promise<MemoryItem[]> {
  throwIfAborted(signal);
  return INITIAL_MEMORIES.map((m) => ({ ...m }));
}

export async function addMemory(
  params: {
    label: string;
    text: string;
    category: MemoryItem['category'];
    privacyLevel: PrivacyLevel;
    sourceThread: string;
    sourceThreadId?: string;
  },
  signal?: AbortSignal
): Promise<MemoryItem> {
  throwIfAborted(signal);
  const now = new Date().toISOString();
  return {
    id: `mem-${crypto.randomUUID()}`,
    label: params.label,
    text: params.text,
    category: params.category,
    privacyLevel: params.privacyLevel,
    sourceThread: params.sourceThread,
    sourceThreadId: params.sourceThreadId,
    updatedAt: 'Just now',
    createdAt: now,
    attached: true,
  };
}

export async function toggleMemoryAttach(
  _id: string,
  currentAttached: boolean,
  signal?: AbortSignal
): Promise<boolean> {
  throwIfAborted(signal);
  return !currentAttached;
}

export async function changeMemoryPrivacy(
  _id: string,
  level: PrivacyLevel,
  signal?: AbortSignal
): Promise<PrivacyLevel> {
  throwIfAborted(signal);
  return level;
}

export async function deleteMemory(
  _id: string,
  signal?: AbortSignal
): Promise<void> {
  throwIfAborted(signal);
  return;
}

// --- Providers ---

export async function getProviders(
  signal?: AbortSignal
): Promise<Record<ProviderId, ProviderConfig>> {
  throwIfAborted(signal);
  return cloneProviders(INITIAL_PROVIDERS);
}

export async function updateProvider(
  _id: ProviderId,
  patch: Partial<ProviderConfig> & { apiKey?: string },
  signal?: AbortSignal
): Promise<Partial<ProviderConfig>> {
  throwIfAborted(signal);
  const { apiKey, ...rest } = patch;
  if (apiKey !== undefined) {
    const trimmed = apiKey.trim();
    return {
      ...rest,
      hasKey: Boolean(trimmed),
      maskedKey: trimmed ? maskApiKey(trimmed) : undefined,
      status: trimmed ? 'connected' : 'add-key',
    };
  }
  return rest;
}

export async function loadProviderModels(
  _id: ProviderId,
  current: ProviderConfig,
  signal?: AbortSignal
): Promise<{ modelsLoaded: boolean; selectedModel: string }> {
  throwIfAborted(signal);
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, 400);
    signal?.addEventListener('abort', onAbort, { once: true });
  });

  const forcedError = shouldTriggerMockError(current, devMockErrorKind);
  if (forcedError) {
    throw new Error(forcedError);
  }

  return {
    modelsLoaded: true,
    selectedModel: current.selectedModel || current.availableModels[0] || '',
  };
}

export function testProviderConnection(
  _id: ProviderId,
  provider: ProviderConfig,
  signal?: AbortSignal
): Promise<ApiTestStatus> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };

    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      if (devMockErrorKind === 'invalid-key') {
        resolve('invalid-key');
        return;
      }
      if (devMockErrorKind === 'rate-limit') {
        resolve('rate-limit');
        return;
      }
      if (
        devMockErrorKind === 'network-timeout' ||
        devMockErrorKind === 'timeout' ||
        (devMockErrorKind === 'ollama-offline' && provider.isLocal)
      ) {
        resolve('network-timeout');
        return;
      }
      if (devMockErrorKind === 'missing-key' && provider.requiresKey) {
        resolve('missing-key');
        return;
      }
      const ok = !provider.requiresKey || provider.hasKey;
      resolve(ok ? 'ok' : 'missing-key');
    }, 450);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

// --- Dashboard & Standalone Comparison ---

export async function getDashboardInitial(signal?: AbortSignal): Promise<{
  prompt: string;
  answers: DashboardAnswer[];
}> {
  throwIfAborted(signal);
  return {
    prompt: INITIAL_DASHBOARD_PROMPT,
    answers: INITIAL_DASHBOARD_ANSWERS.map((a) => ({ ...a })),
  };
}

export async function askAllDashboard(
  params: {
    promptText: string;
    selectedProviders: ProviderId[];
    providers: Record<ProviderId, ProviderConfig>;
    attachedMemoriesCount: number;
    signalsByProvider?: Partial<Record<ProviderId, AbortSignal>>;
  },
  onFinishWriting: (providerId: ProviderId) => void,
  signal?: AbortSignal
): Promise<DashboardAnswer[]> {
  throwIfAborted(signal);
  const {
    promptText,
    selectedProviders,
    providers,
    attachedMemoriesCount,
    signalsByProvider,
  } = params;

  const simulatedCopy: Record<ProviderId, string> = {
    gemini: `For "${promptText}", retrieve approved local memories first, inject only non-restricted facts, and return concise structured guidance.`,
    groq: `Answering "${promptText}" at low latency using ${attachedMemoriesCount} attached memory items from your local SQLite store.`,
    mistral: `Thread state and ${attachedMemoriesCount} memory entries remain local; only this request payload is dispatched to Mistral.`,
    openrouter: `Using unified OpenAI-compatible routing for "${promptText}" with shared memory context attached.`,
    nvidia: `Evaluated "${promptText}" against local project preferences with zero cross-provider leakage.`,
    ollama: `Running 100% locally on this PC for "${promptText}". Full local memory store is accessible offline.`,
  };

  const nextAnswers: DashboardAnswer[] = selectedProviders.map((id, idx) => {
    const provider = providers[id];
    const errMsg = shouldTriggerMockError(provider, devMockErrorKind);
    if (errMsg) {
      return {
        providerId: id,
        model: provider.selectedModel || provider.availableModels[0] || 'default',
        status: 'error',
        latencyLabel: 'failed',
        content: '',
        errorMessage: errMsg,
      };
    }
    const isWriting = idx >= selectedProviders.length - 2;
    if (isWriting) {
      const cardSignal = signalsByProvider?.[id] ?? signal;
      const timer = window.setTimeout(() => {
        cardSignal?.removeEventListener('abort', onAbort);
        if (!cardSignal?.aborted) {
          onFinishWriting(id);
        }
      }, 900);
      const onAbort = () => {
        window.clearTimeout(timer);
      };
      cardSignal?.addEventListener('abort', onAbort, { once: true });
    }
    return {
      providerId: id,
      model:
        provider.selectedModel ||
        provider.availableModels[0] ||
        'default',
      status: isWriting ? 'Writing' : 'Done',
      latencyLabel:
        id === 'ollama'
          ? 'local, still writing'
          : `sample ${(0.8 + idx * 0.4).toFixed(1)} s`,
      content: simulatedCopy[id],
    };
  });

  return nextAnswers;
}

export async function getComparisonInitial(signal?: AbortSignal): Promise<{
  prompt: string;
  answers: ComparisonAnswer[];
}> {
  throwIfAborted(signal);
  return {
    prompt: INITIAL_COMPARISON_PROMPT,
    answers: INITIAL_COMPARISON_ANSWERS.map((a) => ({ ...a })),
  };
}

export async function runComparison(
  params: {
    promptText: string;
    selected: ProviderId[];
    providers: Record<ProviderId, ProviderConfig>;
    attachedMemoriesCount: number;
    currentAnswers: ComparisonAnswer[];
  },
  signal?: AbortSignal
): Promise<ComparisonAnswer[]> {
  throwIfAborted(signal);
  const {
    promptText,
    selected,
    providers,
    attachedMemoriesCount,
    currentAnswers,
  } = params;

  return currentAnswers.map((item) => {
    if (!selected.includes(item.providerId)) return item;
    const p = providers[item.providerId];
    const errMsg = shouldTriggerMockError(p, devMockErrorKind);
    if (errMsg) {
      return {
        ...item,
        model: p.selectedModel || item.model,
        status: 'error',
        latencyLabel: 'failed',
        errorMessage: errMsg,
      };
    }
    return {
      ...item,
      model: p.selectedModel || item.model,
      status: 'done',
      errorMessage: undefined,
      latencyLabel: item.providerId === 'ollama' ? 'local 2.9 s' : 'sample 1.2 s',
      content:
        item.providerId === 'ollama'
          ? `Offline analysis for "${promptText}": all ${attachedMemoriesCount} local memories stay pinned to this workstation with zero network calls.`
          : `${p.name} evaluation for "${promptText}": applied ${attachedMemoriesCount} approved memory entries under read-only local-first policy.`,
    };
  });
}

// --- Multi-Round Chat Compare ---

export async function generateCompareResults(
  params: {
    question: string;
    includeContext: boolean;
    activeProviderId: ProviderId;
    thread: ChatThread;
    providers: Record<ProviderId, ProviderConfig>;
    attachedMemories: MemoryItem[];
    modelIds: ProviderId[];
    reuseCurrentAnswer?: boolean;
  },
  signal?: AbortSignal
): Promise<Partial<Record<ProviderId, CompareResultEntry>>> {
  throwIfAborted(signal);
  const {
    question,
    includeContext,
    activeProviderId,
    thread,
    providers,
    attachedMemories,
    modelIds,
    reuseCurrentAnswer = false,
  } = params;

  const results: Partial<Record<ProviderId, CompareResultEntry>> = {};

  if (reuseCurrentAnswer) {
    const currentProv = providers[activeProviderId];
    const lastUserMsg = [...thread.messages]
      .reverse()
      .find((m) => m.type === 'user');
    const currentAssistant = [...thread.messages]
      .reverse()
      .find(
        (m) => m.type === 'assistant' && m.providerId === activeProviderId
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
          thread,
          attachedMemories
        );

    results[activeProviderId] = {
      providerId: activeProviderId,
      model:
        currentProv.selectedModel ||
        currentProv.availableModels[0] ||
        'default',
      isCurrent: true,
      status: 'done',
      text: currentFullText,
      fullText: currentFullText,
    };
  }

  modelIds.forEach((id) => {
    const p = providers[id];
    const fullText = buildMockCompareAnswer(
      p,
      question,
      includeContext,
      thread,
      attachedMemories
    );
    results[id] = {
      providerId: id,
      model: p.selectedModel || p.availableModels[0] || 'chosen from /models',
      isCurrent: id === activeProviderId,
      status: 'loading',
      text: '',
      fullText,
    };
  });

  return results;
}

export async function generateSingleCompareEntry(
  params: {
    providerId: ProviderId;
    question: string;
    includeContext: boolean;
    isCurrent: boolean;
    thread: ChatThread;
    provider: ProviderConfig;
    attachedMemories: MemoryItem[];
  },
  signal?: AbortSignal
): Promise<CompareResultEntry> {
  throwIfAborted(signal);
  const fullText = buildMockCompareAnswer(
    params.provider,
    params.question,
    params.includeContext,
    params.thread,
    params.attachedMemories
  );

  return {
    providerId: params.providerId,
    model:
      params.provider.selectedModel ||
      params.provider.availableModels[0] ||
      'chosen from /models',
    isCurrent: params.isCurrent,
    status: 'loading',
    text: '',
    fullText,
  };
}

function streamWords(
  providerId: ProviderId,
  fullText: string,
  wordDelayMs: number,
  timers: number[],
  onUpdate: (patch: Partial<CompareResultEntry>) => void
) {
  const words = fullText.split(' ');
  let cursor = 0;

  const tick = () => {
    cursor = Math.min(words.length, cursor + (providerId === 'ollama' ? 2 : 3));
    const slice = words.slice(0, cursor).join(' ');
    const finished = cursor >= words.length;

    onUpdate({
      status: finished ? 'done' : 'streaming',
      text: slice,
    });

    if (!finished) {
      const id = window.setTimeout(tick, wordDelayMs);
      timers.push(id);
    }
  };

  tick();
}

export function streamCompareRound(params: {
  modelsToRun: ProviderId[];
  resultsMap: Partial<Record<ProviderId, CompareResultEntry>>;
  onUpdate: (providerId: ProviderId, patch: Partial<CompareResultEntry>) => void;
}): () => void {
  const { modelsToRun, resultsMap, onUpdate } = params;
  const timers: number[] = [];

  const nonOllama = modelsToRun.filter((id) => id !== 'ollama');
  const errorCandidateId: ProviderId | null = modelsToRun.includes('openrouter')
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

    const devErr =
      devMockErrorKind !== 'none'
        ? devMockErrorKind === 'ollama-offline'
          ? id === 'ollama'
            ? getMockErrorMessage('ollama-offline')
            : undefined
          : getMockErrorMessage(devMockErrorKind)
        : undefined;

    if (devErr || id === errorCandidateId) {
      const errTimer = window.setTimeout(() => {
        onUpdate(id, {
          status: 'error',
          errorMessage: devErr || 'Rate limit reached',
        });
      }, startDelay);
      timers.push(errTimer);
      return;
    }

    const wordDelay = id === 'ollama' ? 135 : 70;
    const streamTimer = window.setTimeout(() => {
      streamWords(id, entry.fullText, wordDelay, timers, (patch) =>
        onUpdate(id, patch)
      );
    }, startDelay);
    timers.push(streamTimer);
  });

  return () => {
    timers.forEach((t) => window.clearTimeout(t));
  };
}

export function streamCompareColumn(params: {
  providerId: ProviderId;
  fullText: string;
  startDelayMs?: number;
  onUpdate: (patch: Partial<CompareResultEntry>) => void;
}): () => void {
  const { providerId, fullText, startDelayMs = 450, onUpdate } = params;
  const timers: number[] = [];
  const wordDelay = providerId === 'ollama' ? 135 : 70;

  const timer = window.setTimeout(() => {
    streamWords(providerId, fullText, wordDelay, timers, onUpdate);
  }, startDelayMs);
  timers.push(timer);

  return () => {
    timers.forEach((t) => window.clearTimeout(t));
  };
}

// --- Privacy Settings ---

let mockPrivacySettings: PrivacySettings = {
  strictLocalMode: false,
  stripIdentifiers: true,
  requireApproval: true,
};

export async function getPrivacySettings(
  signal?: AbortSignal
): Promise<PrivacySettings> {
  throwIfAborted(signal);
  return { ...mockPrivacySettings };
}

export async function updatePrivacySettings(
  patch: Partial<PrivacySettings>,
  signal?: AbortSignal
): Promise<PrivacySettings> {
  throwIfAborted(signal);
  mockPrivacySettings = { ...mockPrivacySettings, ...patch };
  return { ...mockPrivacySettings };
}
