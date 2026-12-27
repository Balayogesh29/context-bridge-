export type ProviderId =
  | 'gemini'
  | 'groq'
  | 'mistral'
  | 'openrouter'
  | 'nvidia'
  | 'ollama';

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
  apiKey: string;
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
  category: 'Project' | 'Preference' | 'Privacy';
  privacyLevel: PrivacyLevel;
  sourceThread: string;
  updatedAt: string;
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
  pickedFromDashboard?: boolean;
  schemaRows?: SchemaRow[];
  usedMemories?: string[];
  alternatives?: AlternativeAnswer[];
  carriedMessagesCount?: number;
  carriedMemoriesCount?: number;
  timestamp: string;
}

export interface ChatThread {
  id: string;
  title: string;
  activeProviderId: ProviderId;
  messages: ChatMessage[];
  privacyMode: 'cloud-allowed' | 'local-only';
  updatedAt: string;
}

export interface DashboardAnswer {
  providerId: ProviderId;
  model: string;
  status: 'Done' | 'Writing';
  latencyLabel: string;
  content: string;
}

export interface ComparisonAnswer {
  providerId: ProviderId;
  model: string;
  tierLabel: 'Cloud' | 'Local, offline';
  latencyLabel: string;
  content: string;
}

export type SettingsSubSection =
  | 'api-keys'
  | 'privacy'
  | 'appearance'
  | 'shortcuts'
  | 'about';
