import {
  ChatThread,
  ComparisonAnswer,
  DashboardAnswer,
  MemoryItem,
  ProviderConfig,
  ProviderId,
} from '../types';

export const INITIAL_PROVIDERS: Record<ProviderId, ProviderConfig> = {
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    monogram: 'Ge',
    subtitle: 'Free key from Google AI Studio',
    modalSubtitle: 'Multimodal and fast reasoning via Google AI Studio',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    apiKey: 'AIzaSyD9x8K2mPqL7vR4tN6wJ1cB5fH3z',
    requiresKey: true,
    selectedModel: 'gemini-3.8-flash',
    availableModels: [
      'gemini-3.8-flash',
      'gemini-3.8-pro',
      'gemini-2.5-flash-lite',
    ],
    modelsLoaded: true,
    status: 'connected',
    isLocal: false,
    privacyNote: 'Cloud only',
    dotColor: '#60A5FA',
    badgeBgLight: '#E0ECFF',
    badgeTextLight: '#1D4ED8',
    badgeBgDark: 'rgba(96, 165, 250, 0.18)',
    badgeTextDark: '#93C5FD',
  },
  groq: {
    id: 'groq',
    name: 'Groq',
    monogram: 'G',
    subtitle: 'Very fast open models',
    modalSubtitle: 'Low-latency inference on open-weight models',
    baseUrl: 'https://api.groq.com/openai/v1',
    apiKey: 'gsk_9kLp2mN7xR4vQ8wJ3cB6fH1zT5yA8dE2',
    requiresKey: true,
    selectedModel: 'openai/gpt-oss-120b',
    availableModels: [
      'openai/gpt-oss-120b',
      'llama-3.3-70b-versatile',
      'mixtral-8x7b-32768',
    ],
    modelsLoaded: true,
    status: 'connected',
    isLocal: false,
    privacyNote: 'Cloud only',
    dotColor: '#FB923C',
    badgeBgLight: '#FFEDD5',
    badgeTextLight: '#C2410C',
    badgeBgDark: 'rgba(251, 146, 60, 0.18)',
    badgeTextDark: '#FDBA74',
  },
  mistral: {
    id: 'mistral',
    name: 'Mistral',
    monogram: 'M',
    subtitle: 'Chat and embeddings',
    modalSubtitle: 'European frontier chat and embedding endpoints',
    baseUrl: 'https://api.mistral.ai/v1',
    apiKey: 'msk_7vR4tN6wJ1cB5fH3z9kLp2mN7xR4vQ8',
    requiresKey: true,
    selectedModel: 'mistral-large-latest',
    availableModels: [
      'mistral-large-latest',
      'mistral-small-latest',
      'codestral-latest',
    ],
    modelsLoaded: false,
    status: 'connected',
    isLocal: false,
    privacyNote: 'Cloud only',
    dotColor: '#FACC15',
    badgeBgLight: '#FEF3C7',
    badgeTextLight: '#A16207',
    badgeBgDark: 'rgba(250, 204, 21, 0.18)',
    badgeTextDark: '#FDE047',
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    monogram: 'OR',
    subtitle: 'Many models behind one key',
    modalSubtitle: 'Unified gateway across open and commercial models',
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKey: '',
    requiresKey: true,
    selectedModel: '',
    availableModels: [
      'meta-llama/llama-3.3-70b-instruct:free',
      'qwen/qwen-2.5-coder-32b-instruct:free',
      'deepseek/deepseek-r1:free',
    ],
    modelsLoaded: false,
    status: 'add-key',
    isLocal: false,
    privacyNote: 'Cloud only',
    dotColor: '#A58BFF',
    badgeBgLight: '#EDE9FE',
    badgeTextLight: '#5B3FD6',
    badgeBgDark: 'rgba(165, 139, 255, 0.18)',
    badgeTextDark: '#C5B3FF',
  },
  nvidia: {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    monogram: 'N',
    subtitle: 'Open models, free developer access',
    modalSubtitle: 'Open models through an OpenAI-compatible API',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKey: '',
    requiresKey: true,
    selectedModel: '',
    availableModels: [
      'nvidia/llama-3.1-nemotron-70b-instruct',
      'meta/llama-3.3-70b-instruct',
      'qwen/qwen2.5-coder-32b-instruct',
    ],
    modelsLoaded: false,
    status: 'add-key',
    isLocal: false,
    privacyNote: 'Cloud only',
    dotColor: '#4ADE80',
    badgeBgLight: '#DCFCE7',
    badgeTextLight: '#15803D',
    badgeBgDark: 'rgba(74, 222, 128, 0.18)',
    badgeTextDark: '#86EFAC',
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama',
    monogram: 'O',
    subtitle: 'Runs on this PC, no key needed',
    modalSubtitle: '100% offline local inference on your workstation',
    baseUrl: 'http://localhost:11434/v1',
    apiKey: '',
    requiresKey: false,
    selectedModel: 'llama3.2',
    availableModels: ['llama3.2', 'qwen2.5-coder:14b', 'mistral:7b'],
    modelsLoaded: true,
    status: 'local',
    isLocal: true,
    privacyNote: 'Safe for private memory',
    dotColor: '#94A3B8',
    badgeBgLight: '#F1F5F9',
    badgeTextLight: '#334155',
    badgeBgDark: 'rgba(255, 255, 255, 0.1)',
    badgeTextDark: '#E2E8F0',
  },
};

export const PROVIDER_ORDER: ProviderId[] = [
  'gemini',
  'groq',
  'mistral',
  'openrouter',
  'nvidia',
  'ollama',
];

export const INITIAL_MEMORIES: MemoryItem[] = [
  {
    id: 'mem-1',
    label: 'Project: ContextBridge',
    text: 'Project: ContextBridge, Windows, local-first',
    category: 'Project',
    privacyLevel: 'cloud-allowed',
    sourceThread: 'Shared memory across LLMs',
    updatedAt: 'Today, 09:14',
    attached: true,
  },
  {
    id: 'mem-2',
    label: 'Prefers short answers',
    text: 'Preference: short, code-first answers',
    category: 'Preference',
    privacyLevel: 'cloud-allowed',
    sourceThread: 'Gemini - Code refactoring',
    updatedAt: 'Yesterday, 18:42',
    attached: true,
  },
  {
    id: 'mem-3',
    label: 'Windows, local-first',
    text: 'Privacy: keep drafts on this PC',
    category: 'Privacy',
    privacyLevel: 'local-only',
    sourceThread: 'Ollama - Local sandbox',
    updatedAt: 'Dec 15, 21:05',
    attached: true,
  },
  {
    id: 'mem-4',
    label: 'SQLite schema preference',
    text: 'Use single-file SQLite with FTS5 and cosine vector column for local memory',
    category: 'Project',
    privacyLevel: 'redacted',
    sourceThread: 'Shared memory across LLMs',
    updatedAt: 'Dec 14, 14:20',
    attached: false,
  },
];

export const INITIAL_DASHBOARD_PROMPT =
  'How can a local-first app keep one shared memory across different LLMs?';

export const INITIAL_DASHBOARD_ANSWERS: DashboardAnswer[] = [
  {
    providerId: 'gemini',
    model: 'gemini-3.8-flash',
    status: 'Done',
    latencyLabel: 'sample 1.4 s',
    content:
      'Store memories in a local database and tag each one with a privacy level. Before any call, search the store and attach only the entries that model is allowed to see.',
  },
  {
    providerId: 'groq',
    model: 'openai/gpt-oss-120b',
    status: 'Done',
    latencyLabel: 'sample 0.9 s',
    content:
      'Treat memory as your own data layer, not the model. Every request is rebuilt from local history plus retrieved facts, so switching providers loses nothing.',
  },
  {
    providerId: 'mistral',
    model: 'chosen from /models',
    status: 'Done',
    latencyLabel: 'sample 1.7 s',
    content:
      'Keep one thread id across providers. Tag each message with the model that wrote it, then send the recent messages and the relevant memories to whichever model you pick next.',
  },
  {
    providerId: 'openrouter',
    model: 'a :free model',
    status: 'Done',
    latencyLabel: 'sample 2.2 s',
    content:
      'Use a single memory service that every adapter calls. Providers only differ in base URL, key and model name, so the memory logic never changes.',
  },
  {
    providerId: 'nvidia',
    model: 'chosen from /models',
    status: 'Done',
    latencyLabel: 'sample 2.6 s',
    content:
      'Extract short facts after each reply, ask the user to approve them, and retrieve with keyword plus vector search. Summarise old chat so context fits each model.',
  },
  {
    providerId: 'ollama',
    model: 'llama3.2',
    status: 'Writing',
    latencyLabel: 'local, still writing',
    content:
      'Everything stays on this PC. The memory store is a local file, and the local model reads it directly, so nothing leaves the machine unless you allow a cloud model for that...',
  },
];

export const INITIAL_COMPARISON_PROMPT =
  'Analyze privacy-aware local-first data synchronization';

export const INITIAL_COMPARISON_ANSWERS: ComparisonAnswer[] = [
  {
    providerId: 'groq',
    model: 'openai/gpt-oss-120b',
    tierLabel: 'Cloud',
    latencyLabel: 'sample 0.9 s',
    content:
      'Keep the source of truth in a local SQLite database and treat every cloud call as a read-only request. Memories are written locally, tagged with a privacy level, and only approved entries are attached to a prompt. Sync between devices can then be an encrypted export instead of a live cloud copy.',
  },
  {
    providerId: 'gemini',
    model: 'gemini-3.8-flash',
    tierLabel: 'Cloud',
    latencyLabel: 'sample 1.4 s',
    content:
      'Index memories locally with full-text and vector search, then filter them by privacy level before routing. Sensitive items never leave the machine, while low-risk items can be summarised and sent to a cloud model, so each provider sees only the context it needs.',
  },
  {
    providerId: 'ollama',
    model: 'llama3.2',
    tierLabel: 'Local, offline',
    latencyLabel: 'sample 3.1 s',
    content:
      'In strict mode everything runs on this device. The local model reads the full memory store, drafts the answer, and nothing is sent over the network. Cloud models stay available for prompts you mark as non-sensitive.',
  },
  {
    providerId: 'mistral',
    model: 'mistral-large-latest',
    tierLabel: 'Cloud',
    latencyLabel: 'sample 1.6 s',
    content:
      'Separate sync payloads into deterministic CRDT deltas encrypted with a device key. Local-only memories stay pinned to the workstation keyring and never enter the outbound sync log.',
  },
  {
    providerId: 'openrouter',
    model: 'llama-3.3-70b:free',
    tierLabel: 'Cloud',
    latencyLabel: 'sample 2.1 s',
    content:
      'Wrap every model adapter behind a single privacy router. Before an HTTP request leaves the client, strip redacted spans and record an immutable audit entry in SQLite.',
  },
  {
    providerId: 'nvidia',
    model: 'nemotron-70b',
    tierLabel: 'Cloud',
    latencyLabel: 'sample 2.4 s',
    content:
      'Generate local embeddings for all memory fragments first so semantic retrieval runs completely offline; only top-k non-sensitive snippets are serialized into the provider payload.',
  },
];

export const INITIAL_THREADS: ChatThread[] = [
  {
    id: 'thread-shared-memory',
    title: 'Shared memory across LLMs',
    activeProviderId: 'groq',
    privacyMode: 'cloud-allowed',
    updatedAt: 'Just now',
    messages: [
      {
        id: 'msg-1',
        type: 'user',
        content:
          'How can a local-first app keep one shared memory across different LLMs?',
        timestamp: '09:12',
      },
      {
        id: 'msg-2',
        type: 'assistant',
        providerId: 'gemini',
        model: 'gemini-3.8-flash',
        pickedFromDashboard: true,
        content:
          'Store memories in a local database and tag each one with a privacy level. Before any call, search the store and attach only the entries that model is allowed to see.',
        timestamp: '09:12',
      },
      {
        id: 'msg-3',
        type: 'switch-notice',
        providerId: 'groq',
        carriedMessagesCount: 2,
        carriedMemoriesCount: 3,
        content: 'Switched to Groq: 2 messages and 3 memories carried over',
        timestamp: '09:13',
      },
      {
        id: 'msg-4',
        type: 'user',
        content: 'Good. Which tables do I need in SQLite for this?',
        timestamp: '09:14',
      },
      {
        id: 'msg-5',
        type: 'assistant',
        providerId: 'groq',
        model: 'openai/gpt-oss-120b',
        content: 'Following the approach above, three tables are enough to start:',
        schemaRows: [
          { table: 'threads', columns: 'id, title, created_at' },
          {
            table: 'messages',
            columns: 'id, thread_id, role, provider, model, content, created_at',
          },
          {
            table: 'memories',
            columns:
              'id, text, tags, privacy_level, embedding, source_thread, updated_at',
          },
        ],
        usedMemories: [
          'Project: ContextBridge',
          'Prefers short answers',
          'Windows, local-first',
        ],
        timestamp: '09:14',
      },
    ],
  },
  {
    id: 'thread-gemini-refactor',
    title: 'Gemini - Code refactoring',
    activeProviderId: 'gemini',
    privacyMode: 'cloud-allowed',
    updatedAt: 'Yesterday',
    messages: [
      {
        id: 'g-1',
        type: 'user',
        content:
          'Refactor our Windows credential vault wrapper so no raw secret ever touches SQLite.',
        timestamp: 'Yesterday',
      },
      {
        id: 'g-2',
        type: 'assistant',
        providerId: 'gemini',
        model: 'gemini-3.8-flash',
        content:
          'Keep the vault adapter behind a dedicated IPC boundary that returns only masked fingerprints (`••••1a2b`) to the renderer and stores only provider IDs in SQLite.',
        usedMemories: ['Project: ContextBridge', 'Windows, local-first'],
        timestamp: 'Yesterday',
      },
    ],
  },
  {
    id: 'thread-groq-speed',
    title: 'Groq - Fast inference test',
    activeProviderId: 'groq',
    privacyMode: 'cloud-allowed',
    updatedAt: '2d ago',
    messages: [
      {
        id: 'gr-1',
        type: 'user',
        content: 'Benchmark streaming chunk cadence for 400-token code replies.',
        timestamp: '2d ago',
      },
      {
        id: 'gr-2',
        type: 'assistant',
        providerId: 'groq',
        model: 'openai/gpt-oss-120b',
        content:
          'First token arrived in 180 ms and full 400-token output settled in 0.9 s with shared memory injection enabled.',
        usedMemories: ['Prefers short answers'],
        timestamp: '2d ago',
      },
    ],
  },
  {
    id: 'thread-mistral-outline',
    title: 'Mistral - Project outline',
    activeProviderId: 'mistral',
    privacyMode: 'cloud-allowed',
    updatedAt: '3d ago',
    messages: [
      {
        id: 'm-1',
        type: 'user',
        content: 'Draft a minimal 3-phase local-first roadmap for ContextBridge.',
        timestamp: '3d ago',
      },
      {
        id: 'm-2',
        type: 'assistant',
        providerId: 'mistral',
        model: 'mistral-large-latest',
        content:
          'Phase 1: Local SQLite memory store + privacy tags. Phase 2: Unified OpenAI-compatible provider adapters + vault keys. Phase 3: Side-by-side comparison and encrypted device sync.',
        usedMemories: ['Project: ContextBridge'],
        timestamp: '3d ago',
      },
    ],
  },
  {
    id: 'thread-ollama-sandbox',
    title: 'Ollama - Local sandbox',
    activeProviderId: 'ollama',
    privacyMode: 'local-only',
    updatedAt: '4d ago',
    messages: [
      {
        id: 'o-1',
        type: 'user',
        content: 'Summarize my private architecture notes without calling any cloud API.',
        timestamp: '4d ago',
      },
      {
        id: 'o-2',
        type: 'assistant',
        providerId: 'ollama',
        model: 'llama3.2',
        content:
          'Running locally via http://localhost:11434/v1. All 3 private notes were read directly from the local memory file with zero outbound network requests.',
        usedMemories: ['Windows, local-first'],
        timestamp: '4d ago',
      },
    ],
  },
  {
    id: 'thread-openrouter-bench',
    title: 'OpenRouter - Benchmarking',
    activeProviderId: 'openrouter',
    privacyMode: 'cloud-allowed',
    updatedAt: '5d ago',
    messages: [
      {
        id: 'or-1',
        type: 'user',
        content: 'Compare free-tier routing latency across three open models.',
        timestamp: '5d ago',
      },
      {
        id: 'or-2',
        type: 'assistant',
        providerId: 'openrouter',
        model: 'meta-llama/llama-3.3-70b-instruct:free',
        content:
          'Llama 3.3 70B averaged 2.2 s, Qwen 2.5 Coder 32B averaged 1.9 s, and DeepSeek R1 averaged 3.4 s when supplied with 3 short memory entries.',
        usedMemories: ['Prefers short answers'],
        timestamp: '5d ago',
      },
    ],
  },
  {
    id: 'thread-nvidia-review',
    title: 'NVIDIA NIM - Model review',
    activeProviderId: 'nvidia',
    privacyMode: 'cloud-allowed',
    updatedAt: '6d ago',
    messages: [
      {
        id: 'nv-1',
        type: 'user',
        content: 'Evaluate Nemotron-70B for structured JSON memory extraction.',
        timestamp: '6d ago',
      },
      {
        id: 'nv-2',
        type: 'assistant',
        providerId: 'nvidia',
        model: 'nvidia/llama-3.1-nemotron-70b-instruct',
        content:
          'Schema adherence is consistent across multi-turn transcripts; recommend setting temperature to 0.1 when extracting privacy-tagged facts.',
        usedMemories: ['Project: ContextBridge'],
        timestamp: '6d ago',
      },
    ],
  },
];
