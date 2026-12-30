export type ProviderId =
  | 'gemini'
  | 'groq'
  | 'mistral'
  | 'openrouter'
  | 'nvidia'
  | 'ollama';

export const PROVIDER_ORDER: ProviderId[] = [
  'gemini',
  'groq',
  'mistral',
  'openrouter',
  'nvidia',
  'ollama',
];

export type AppView =
  | 'dashboard'
  | 'chat'
  | 'comparison'
  | 'memory'
  | 'privacy'
  | 'api-settings';

export type PrivacyLevel = 'local-only' | 'redacted' | 'cloud-allowed';

export interface ProviderConfig {
  id: ProviderId;
  name: string;
  monogram: string;
  subtitle: string;
  modalSubtitle: string;
  baseUrl: string;
  hasKey: boolean;
  maskedKey?: string;
  requiresKey: boolean;
  selectedModel: string;
  availableModels: string[];
  modelsLoaded: boolean;
  status: 'connected' | 'add-key' | 'local';
  isLocal: boolean;
  privacyNote: string;
  dotColor: string;
  badgeBgLight: string;
  badgeTextLight: string;
  badgeBgDark: string;
  badgeTextDark: string;
}

export interface MemoryItem {
  id: string;
  label: string;
  text: string;
  tags?: string;
  category: 'Project' | 'Preference' | 'Privacy';
  privacyLevel: PrivacyLevel;
  status?: 'pending' | 'approved';
  sourceThread: string;
  sourceThreadId?: string;
  updatedAt: string;
  createdAt: string;
  attached: boolean;
}

export interface SchemaRow {
  table: string;
  columns: string;
}

export type CompareColumnStatus = 'loading' | 'streaming' | 'done' | 'error';

export interface CompareResultEntry {
  providerId: ProviderId;
  model: string;
  isCurrent: boolean;
  status: CompareColumnStatus;
  text: string;
  fullText: string;
  errorMessage?: string;
}

export interface CompareRound {
  id: number;
  prompt: string;
  includeContext: boolean;
  results: Partial<Record<ProviderId, CompareResultEntry>>;
}

export interface AlternativeAnswer {
  providerId: ProviderId;
  model: string;
  text: string;
}

export interface ChatMessage {
  id: string;
  type: 'user' | 'assistant' | 'switch-notice';
  providerId?: ProviderId;
  model?: string;
  content: string;
  status?: 'sending' | 'streaming' | 'done' | 'error';
  errorMessage?: string;
  pickedFromDashboard?: boolean;
  schemaRows?: SchemaRow[];
  usedMemories?: string[];
  alternatives?: AlternativeAnswer[];
  carriedMessagesCount?: number;
  carriedMemoriesCount?: number;
  timestamp: string;
  createdAt: string;
}

export interface ChatThread {
  id: string;
  title: string;
  activeProviderId: ProviderId;
  messages: ChatMessage[];
  privacyMode: 'cloud-allowed' | 'local-only';
  updatedAt: string;
  createdAt: string;
  sourceKey?: string;
}

export interface PrivacySettings {
  strictLocalMode: boolean;
  stripIdentifiers: boolean;
  requireApproval: boolean;
}

export function formatRelativeTime(isoOrLabel: string): string {
  const parsed = Date.parse(isoOrLabel);
  if (Number.isNaN(parsed)) return isoOrLabel;
  const diffMs = Date.now() - parsed;
  if (diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return new Date(parsed).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export interface DashboardAnswer {
  providerId: ProviderId;
  model: string;
  status: 'Done' | 'Writing' | 'error';
  latencyLabel: string;
  content: string;
  errorMessage?: string;
}

export interface ComparisonAnswer {
  providerId: ProviderId;
  model: string;
  tierLabel: 'Cloud' | 'Local, offline';
  latencyLabel: string;
  content: string;
  status?: 'done' | 'loading' | 'error';
  errorMessage?: string;
}

export type MockErrorKind =
  | 'none'
  | 'missing-key'
  | 'rate-limit'
  | 'timeout'
  | 'ollama-offline'
  | 'model-not-found'
  | 'invalid-key'
  | 'network-timeout';

export type ApiTestStatus =
  | 'ok'
  | 'missing-key'
  | 'invalid-key'
  | 'rate-limit'
  | 'network-timeout';

export type SettingsSubSection =
  | 'api-keys'
  | 'privacy'
  | 'appearance'
  | 'shortcuts'
  | 'about';
