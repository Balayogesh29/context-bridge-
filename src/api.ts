import {
  INITIAL_COMPARISON_ANSWERS,
  INITIAL_COMPARISON_PROMPT,
  INITIAL_DASHBOARD_ANSWERS,
  INITIAL_DASHBOARD_PROMPT,
  INITIAL_PROVIDERS,
} from './data/mockData';
import {
  ApiTestStatus,
  ChatMessage,
  ChatThread,
  CompareResultEntry,
  ComparisonAnswer,
  DashboardAnswer,
  formatRelativeTime,
  MemoryItem,
  MockErrorKind,
  PrivacyLevel,
  PrivacySettings,
  ProviderConfig,
  ProviderId,
} from './types';

export { PROVIDER_ORDER } from './types';

export const API_BASE =
  (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') ||
  'http://127.0.0.1:8000';

const SELECTED_MODELS_STORAGE_KEY = 'contextbridge-selected-models';

export class ApiHttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
  }
}

export async function requestJson<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new Error(
      `Backend server is not running at ${API_BASE}. Start the backend and try again.`
    );
  }

  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const detail =
      data &&
      typeof data === 'object' &&
      'detail' in data &&
      typeof (data as { detail: unknown }).detail === 'string'
        ? (data as { detail: string }).detail
        : `Request failed (${response.status}).`;
    throw new ApiHttpError(response.status, detail);
  }

  return data as T;
}

function readSelectedModelsMap(): Partial<Record<ProviderId, string>> {
  try {
    const raw = localStorage.getItem(SELECTED_MODELS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSelectedModel(id: ProviderId, model: string): void {
  try {
    const map = readSelectedModelsMap();
    if (model) {
      map[id] = model;
    } else {
      delete map[id];
    }
    localStorage.setItem(SELECTED_MODELS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

const NON_CHAT_MODEL_KEYWORDS = [
  'embed',
  'whisper',
  'tts',
  'speech',
  'voice',
  'transcrib',
  'playai',
  'orpheus',
  'voxtral',
  'dall-e',
  'imagen',
  'moderation',
  'rerank',
  'audio',
  'realtime',
  'guard',
];

function isNonChatModel(model: string): boolean {
  const lower = model.toLowerCase();
  return NON_CHAT_MODEL_KEYWORDS.some((kw) => lower.includes(kw));
}

function pickDefaultChatModel(id: ProviderId, models: string[]): string {
  if (id === 'groq' && models.includes('openai/gpt-oss-120b')) {
    return 'openai/gpt-oss-120b';
  }
  const chatModels = models.filter((m) => !isNonChatModel(m));
  return chatModels[0] || '';
}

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

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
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

interface BackendThreadRow {
  id: number;
  title: string;
  created_at: string;
}

interface BackendAlternativeRow {
  id: number;
  provider: string;
  model: string;
  content: string;
  created_at: string;
}

interface BackendMessageRow {
  id: number;
  thread_id: number;
  role: 'user' | 'assistant';
  provider: string | null;
  model: string | null;
  content: string;
  is_private?: number;
  created_at: string;
  alternatives?: BackendAlternativeRow[];
}

function toIsoUtc(ts: string): string {
  if (!ts) return new Date().toISOString();
  return ts.includes('T') ? ts : `${ts.replace(' ', 'T')}Z`;
}

export function mapBackendMessage(row: BackendMessageRow): ChatMessage {
  const createdAt = toIsoUtc(row.created_at);
  return {
    id: String(row.id),
    type: row.role === 'user' ? 'user' : 'assistant',
    providerId: (row.provider as ProviderId | null) ?? undefined,
    model: row.model ?? undefined,
    status: 'done',
    content: row.content,
    alternatives: (row.alternatives ?? []).map((alt) => ({
      providerId: alt.provider as ProviderId,
      model: alt.model,
      text: alt.content,
    })),
    timestamp: formatRelativeTime(createdAt),
    createdAt,
  };
}

export async function getThreadMessages(
  threadId: string,
  signal?: AbortSignal
): Promise<ChatMessage[]> {
  const rows = await requestJson<BackendMessageRow[]>(
    `/threads/${threadId}/messages`,
    { signal }
  );
  return rows.map(mapBackendMessage);
}

export async function getThreads(
  signal?: AbortSignal
): Promise<ChatThread[]> {
  const rows = await requestJson<BackendThreadRow[]>('/threads', { signal });
  const messageLists = await Promise.all(
    rows.map((row) =>
      requestJson<BackendMessageRow[]>(`/threads/${row.id}/messages`, {
        signal,
      })
    )
  );

  return rows.map((row, idx) => {
    const rawMessages = messageLists[idx] ?? [];
    const messages = rawMessages.map(mapBackendMessage);
    const lastWithProvider = [...messages]
      .reverse()
      .find((m) => Boolean(m.providerId));
    const hasPrivate = rawMessages.some((m) => Boolean(m.is_private));
    const createdAt = toIsoUtc(row.created_at);
    const lastCreatedAt =
      messages.length > 0
        ? messages[messages.length - 1].createdAt
        : createdAt;

    return {
      id: String(row.id),
      title: row.title,
      activeProviderId: lastWithProvider?.providerId ?? 'groq',
      privacyMode: hasPrivate ? 'local-only' : 'cloud-allowed',
      updatedAt: formatRelativeTime(lastCreatedAt),
      createdAt,
      messages,
    };
  });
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
  const row = await requestJson<BackendThreadRow>('/threads', {
    method: 'POST',
    body: JSON.stringify({ title: params.title }),
    signal,
  });

  const createdAt = toIsoUtc(row.created_at);
  return {
    id: String(row.id),
    title: row.title,
    activeProviderId: params.activeProviderId,
    privacyMode: params.privacyMode,
    updatedAt: formatRelativeTime(createdAt),
    createdAt,
    messages: [],
    sourceKey: params.sourceKey,
  };
}

export async function renameThread(
  threadId: string,
  title: string,
  signal?: AbortSignal
): Promise<{ id: string; title: string }> {
  const row = await requestJson<BackendThreadRow>(`/threads/${threadId}`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
    signal,
  });
  return { id: String(row.id), title: row.title };
}

export async function deleteThread(
  threadId: string,
  signal?: AbortSignal
): Promise<void> {
  await requestJson<{ deleted: boolean; id: number }>(`/threads/${threadId}`, {
    method: 'DELETE',
    signal,
  });
}

export async function streamChatMessage(
  params: {
    threadId: string;
    providerId: ProviderId;
    model: string;
    content: string;
  },
  callbacks: {
    onDelta: (delta: string) => void;
    onDone: (payload: {
      memoryIds: number[];
      userMessage: ChatMessage;
      assistantMessage: ChatMessage;
    }) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/threads/${params.threadId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: params.providerId,
        model: params.model,
        content: params.content,
      }),
      signal,
    });
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new Error(
      `Backend server is not running at ${API_BASE}. Start the backend and try again.`
    );
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status}).`;
    try {
      const data = (await response.json()) as { detail?: unknown };
      if (typeof data?.detail === 'string' && data.detail) {
        detail = data.detail;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiHttpError(response.status, detail);
  }

  if (!response.body) {
    throw new Error('Streaming response body is unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finished = false;

  const processEventBlock = (rawBlock: string) => {
    const lines = rawBlock.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    const parsed = JSON.parse(rawData) as Record<string, unknown>;

    if (eventName === 'error') {
      const msg =
        typeof parsed.detail === 'string' && parsed.detail
          ? parsed.detail
          : 'Chat request failed.';
      throw new Error(msg);
    }

    if (eventName === 'delta' && typeof parsed.delta === 'string') {
      callbacks.onDelta(parsed.delta);
      return;
    }

    if (eventName === 'done') {
      finished = true;
      const rawIds = Array.isArray(parsed.memory_ids) ? parsed.memory_ids : [];
      const memoryIds = rawIds.filter(
        (id): id is number => typeof id === 'number'
      );
      const userRow = parsed.user_message as BackendMessageRow;
      const assistantRow = parsed.assistant_message as BackendMessageRow;
      callbacks.onDone({
        memoryIds,
        userMessage: mapBackendMessage(userRow),
        assistantMessage: mapBackendMessage(assistantRow),
      });
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (value) {
        buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, '\n');
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const block = buffer.slice(0, boundary).trim();
          buffer = buffer.slice(boundary + 2);
          if (block) {
            processEventBlock(block);
          }
          boundary = buffer.indexOf('\n\n');
        }
      }
      if (done) break;
    }

    const trailing = (buffer + decoder.decode()).replace(/\r\n/g, '\n').trim();
    if (trailing) {
      processEventBlock(trailing);
    }
    if (!finished) {
      throw new Error('Stream ended before the reply completed.');
    }
  } finally {
    reader.releaseLock();
  }
}

export async function switchThreadModel(
  params: {
    thread: ChatThread;
    newProviderId: ProviderId;
    newProviderName: string;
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
    content: `Switched to ${params.newProviderName}: ${chatMsgCount} messages carried over`,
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

interface BackendMemoryRow {
  id: number;
  text: string;
  tags: string | null;
  privacy_level: 'private' | 'cloud';
  status: 'pending' | 'approved';
  source_thread: number | null;
  updated_at: string;
}

function toBackendPrivacy(level: PrivacyLevel): 'private' | 'cloud' {
  return level === 'cloud-allowed' ? 'cloud' : 'private';
}

function fromBackendPrivacy(level: string): PrivacyLevel {
  return level === 'cloud' ? 'cloud-allowed' : 'local-only';
}

function mapBackendMemory(row: BackendMemoryRow): MemoryItem {
  const tags = row.tags?.trim() || '';
  const firstTag = tags.split(',')[0]?.trim();
  const label =
    firstTag ||
    (row.text.length > 36 ? `${row.text.slice(0, 36).trimEnd()}...` : row.text);
  const updatedAt = toIsoUtc(row.updated_at);
  const status = row.status === 'approved' ? 'approved' : 'pending';

  return {
    id: String(row.id),
    label,
    text: row.text,
    tags,
    category: 'Project',
    privacyLevel: fromBackendPrivacy(row.privacy_level),
    status,
    sourceThread: row.source_thread ? `Thread #${row.source_thread}` : 'Local memory',
    sourceThreadId: row.source_thread ? String(row.source_thread) : undefined,
    updatedAt: formatRelativeTime(updatedAt),
    createdAt: updatedAt,
    attached: status === 'approved',
  };
}

export async function getMemories(
  signal?: AbortSignal
): Promise<MemoryItem[]> {
  const rows = await requestJson<BackendMemoryRow[]>('/memories', { signal });
  return rows.map(mapBackendMemory);
}

export async function searchMemories(
  query: string,
  signal?: AbortSignal
): Promise<MemoryItem[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return getMemories(signal);
  }
  const rows = await requestJson<BackendMemoryRow[]>(
    `/memories/search?q=${encodeURIComponent(trimmed)}`,
    { signal }
  );
  return rows.map(mapBackendMemory);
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
  const sourceThreadId =
    params.sourceThreadId && /^\d+$/.test(params.sourceThreadId)
      ? Number(params.sourceThreadId)
      : null;
  const row = await requestJson<BackendMemoryRow>('/memories', {
    method: 'POST',
    body: JSON.stringify({
      text: params.text.trim(),
      tags: params.label.trim() || null,
      privacy_level: toBackendPrivacy(params.privacyLevel),
      status: 'pending',
      source_thread: sourceThreadId,
    }),
    signal,
  });
  return mapBackendMemory(row);
}

export async function approveMemory(
  id: string,
  signal?: AbortSignal
): Promise<MemoryItem> {
  const row = await requestJson<BackendMemoryRow>(`/memories/${id}/approve`, {
    method: 'POST',
    signal,
  });
  return mapBackendMemory(row);
}

export async function editMemory(
  id: string,
  patch: {
    label?: string;
    text?: string;
    privacyLevel?: PrivacyLevel;
    status?: 'pending' | 'approved';
  },
  signal?: AbortSignal
): Promise<MemoryItem> {
  const body: Record<string, unknown> = {};
  if (patch.text !== undefined) {
    body.text = patch.text.trim();
  }
  if (patch.label !== undefined) {
    body.tags = patch.label.trim() || null;
  }
  if (patch.privacyLevel !== undefined) {
    body.privacy_level = toBackendPrivacy(patch.privacyLevel);
  }
  if (patch.status !== undefined) {
    body.status = patch.status;
  }
  const row = await requestJson<BackendMemoryRow>(`/memories/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
    signal,
  });
  return mapBackendMemory(row);
}

export async function toggleMemoryAttach(
  id: string,
  currentAttached: boolean,
  signal?: AbortSignal
): Promise<MemoryItem> {
  if (!currentAttached) {
    return approveMemory(id, signal);
  }
  return editMemory(id, { status: 'pending' }, signal);
}

export async function changeMemoryPrivacy(
  id: string,
  level: PrivacyLevel,
  signal?: AbortSignal
): Promise<MemoryItem> {
  return editMemory(id, { privacyLevel: level }, signal);
}

export async function deleteMemory(
  id: string,
  signal?: AbortSignal
): Promise<void> {
  await requestJson<{ deleted: boolean; id: number }>(`/memories/${id}`, {
    method: 'DELETE',
    signal,
  });
}

// --- Providers ---

interface BackendProviderSummary {
  id: ProviderId;
  name: string;
  base_url: string;
  requires_key: boolean;
  has_key: boolean;
}

export async function getProviders(
  signal?: AbortSignal
): Promise<Record<ProviderId, ProviderConfig>> {
  const items = await requestJson<BackendProviderSummary[]>('/providers', {
    signal,
  });
  const savedModels = readSelectedModelsMap();
  const result = {} as Record<ProviderId, ProviderConfig>;

  for (const item of items) {
    const meta = INITIAL_PROVIDERS[item.id];
    const rawSaved = savedModels[item.id] || '';
    const savedModel = rawSaved && !isNonChatModel(rawSaved) ? rawSaved : '';
    result[item.id] = {
      ...meta,
      id: item.id,
      name: item.name,
      baseUrl: item.base_url,
      requiresKey: item.requires_key,
      hasKey: item.has_key,
      maskedKey: undefined,
      selectedModel: savedModel,
      availableModels: savedModel ? [savedModel] : [],
      modelsLoaded: false,
      status: !item.requires_key
        ? 'local'
        : item.has_key
          ? 'connected'
          : 'add-key',
      isLocal: !item.requires_key,
    };
  }

  return result;
}

export async function updateProvider(
  id: ProviderId,
  patch: Partial<ProviderConfig> & { apiKey?: string },
  signal?: AbortSignal
): Promise<Partial<ProviderConfig>> {
  const { apiKey, baseUrl: _ignoredBaseUrl, ...rest } = patch;
  const result: Partial<ProviderConfig> = { ...rest };

  if (rest.selectedModel !== undefined) {
    writeSelectedModel(id, rest.selectedModel);
    if (rest.selectedModel) {
      result.availableModels = rest.availableModels ?? [rest.selectedModel];
    }
  }

  if (apiKey !== undefined) {
    const trimmed = apiKey.trim();
    if (trimmed) {
      const res = await requestJson<{ provider: ProviderId; has_key: boolean }>(
        `/providers/${id}/key`,
        {
          method: 'PUT',
          body: JSON.stringify({ api_key: trimmed }),
          signal,
        }
      );
      result.hasKey = res.has_key;
      result.maskedKey = undefined;
      result.status = res.has_key ? 'connected' : 'add-key';
    } else {
      const res = await requestJson<{
        provider: ProviderId;
        removed: boolean;
        has_key: boolean;
      }>(`/providers/${id}/key`, {
        method: 'DELETE',
        signal,
      });
      result.hasKey = res.has_key;
      result.maskedKey = undefined;
      result.status = id === 'ollama' ? 'local' : 'add-key';
    }
  }

  return result;
}

export async function loadProviderModels(
  id: ProviderId,
  current: ProviderConfig,
  signal?: AbortSignal
): Promise<{
  modelsLoaded: boolean;
  availableModels: string[];
  selectedModel: string;
}> {
  const res = await requestJson<{ provider: ProviderId; models: string[] }>(
    `/providers/${id}/models`,
    { signal }
  );
  const models = Array.isArray(res.models) ? res.models : [];
  const keepCurrent =
    Boolean(current.selectedModel) &&
    models.includes(current.selectedModel) &&
    !isNonChatModel(current.selectedModel);
  const nextSelected = keepCurrent
    ? current.selectedModel
    : pickDefaultChatModel(id, models);
  if (nextSelected !== current.selectedModel) {
    writeSelectedModel(id, nextSelected);
  }
  return {
    modelsLoaded: true,
    availableModels: models,
    selectedModel: nextSelected,
  };
}

export async function testProviderConnection(
  id: ProviderId,
  provider: ProviderConfig,
  signal?: AbortSignal
): Promise<{ status: ApiTestStatus; message: string }> {
  try {
    const res = await requestJson<{
      provider: ProviderId;
      ok: boolean;
      model?: string | null;
      message: string;
    }>(`/providers/${id}/test`, {
      method: 'POST',
      body: JSON.stringify(
        provider.selectedModel ? { model: provider.selectedModel } : {}
      ),
      signal,
    });
    return {
      status: res.ok ? 'ok' : 'network-timeout',
      message: res.message || `Connected to ${provider.name} successfully.`,
    };
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (err instanceof ApiHttpError) {
      if (err.status === 400) {
        return { status: 'missing-key', message: err.message };
      }
      if (err.status === 401) {
        return { status: 'invalid-key', message: err.message };
      }
      if (err.status === 429) {
        return { status: 'rate-limit', message: err.message };
      }
      return { status: 'network-timeout', message: err.message };
    }
    return {
      status: 'network-timeout',
      message:
        err instanceof Error
          ? err.message
          : 'Network error or request timed out.',
    };
  }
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
