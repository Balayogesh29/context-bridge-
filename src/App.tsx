import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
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
import { useCompare } from './hooks/useCompare';
import { useMemories } from './hooks/useMemories';
import { useProviders } from './hooks/useProviders';
import { useThreads } from './hooks/useThreads';
import { AppView, SettingsSubSection } from './types';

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
  const [settingsInfoSection, setSettingsInfoSection] = useState<
    Exclude<SettingsSubSection, 'api-keys' | 'privacy'> | null
  >(null);

  const {
    providers,
    providersError,
    reloadProviders,
    apiKeysDialogOpen,
    setApiKeysDialogOpen,
    apiKeyDialogProvider,
    handleOpenAddKeyForProvider,
    handleUpdateProvider,
    handleLoadModels,
    handleTestProvider,
  } = useProviders();

  const {
    memories,
    visibleMemories,
    searchQuery,
    setSearchQuery,
    memoriesError,
    reloadMemories,
    attachedMemories,
    handleAddMemory,
    handleEditMemory,
    handleToggleMemoryAttach,
    handleChangeMemoryPrivacy,
    handleDeleteMemory,
  } = useMemories();

  const {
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
    chatError,
    handleToggleChatPrivacyMode,
    applyCompareSelection,
  } = useThreads({
    providers,
    memories,
    attachedMemories,
    onLoadProviderModels: handleLoadModels,
    onOpenChatView: () => setActiveView('chat'),
  });

  const {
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
  } = useCompare({
    activeThread,
    providers,
    attachedMemories,
    applyCompareSelection,
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'n'
      ) {
        if (apiKeysDialogOpen || settingsInfoSection !== null) {
          return;
        }
        e.preventDefault();
        clearCompareTimers();
        setIsComparisonViewOpen(false);
        setIsComparePanelOpen(false);
        setDashboardPrompt('');
        setActiveView('dashboard');
        return;
      }

      if (activeView !== 'chat' || e.key !== 'Escape' || e.defaultPrevented) {
        return;
      }
      if (
        apiKeysDialogOpen ||
        settingsInfoSection !== null ||
        isComparePanelOpen ||
        isComparisonViewOpen ||
        mobileSidebarOpen
      ) {
        return;
      }
      clearCompareTimers();
      setIsComparisonViewOpen(false);
      setIsComparePanelOpen(false);
      setActiveView('dashboard');
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [
    activeView,
    apiKeysDialogOpen,
    settingsInfoSection,
    isComparePanelOpen,
    isComparisonViewOpen,
    mobileSidebarOpen,
    clearCompareTimers,
    setDashboardPrompt,
  ]);

  if (providersError && !providers) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center p-6 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <div className="max-w-md w-full rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 text-center space-y-4">
          <AlertCircle className="w-7 h-7 text-rose-400 mx-auto" />
          <div className="space-y-1">
            <h1 className="text-base font-semibold">Cannot connect to backend</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {providersError}
            </p>
          </div>
          <button
            type="button"
            onClick={reloadProviders}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-primary-fg)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  if (!providers || !threadsLoaded) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-primary)]" />
        <p className="text-xs font-medium text-[var(--text-secondary)]">
          Loading workspace...
        </p>
      </div>
    );
  }

  const activeProvider = activeThread?.activeProviderId ?? 'groq';

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleSelectThread = (threadId: string) => {
    clearCompareTimers();
    setActiveThreadId(threadId);
    refreshThreadMessages(threadId);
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
        onCreateThread={() => void handleCreateEmptyThread()}
        onRenameThread={(id, title) => void handleRenameThread(id, title)}
        onDeleteThread={(id) => void handleDeleteThread(id)}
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
          onSelectChatModelName={(providerId, model) =>
            void handleUpdateProvider(providerId, { selectedModel: model })
          }
          onNewChatWithModel={(providerId) =>
            void handleCreateEmptyThread('New chat', providerId)
          }
          onCompareFromChat={handleCompareFromChat}
          onBackToDashboard={() => handleSelectView('dashboard')}
          onOpenApiKeysModal={() => setApiKeysDialogOpen(true)}
          compareButtonRef={compareButtonRef}
        />

        <main className="flex-1 min-h-0 overflow-y-auto">
          {threadsError && (
            <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-4">
              <div
                role="alert"
                className="rounded-xl bg-[var(--bg-surface)] border border-rose-500/40 px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2 text-[var(--text-primary)] min-w-0">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span className="truncate">{threadsError}</span>
                </div>
                <button
                  type="button"
                  onClick={reloadThreads}
                  className="px-3 py-1 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            </div>
          )}

          {activeView === 'dashboard' && (
            <DashboardView
              prompt={dashboardPrompt}
              onPromptChange={setDashboardPrompt}
              answers={dashboardAnswers}
              providers={providers}
              attachedMemoriesCount={attachedMemories.length}
              onAskAll={handleAskAll}
              onRetryAnswer={handleRetryDashboardCard}
              onSelectAndContinue={handleSelectAndContinueFromDashboard}
              onOpenMemoryView={() => handleSelectView('memory')}
            />
          )}

          {activeView === 'chat' &&
            (!activeThread ? (
              <div className="h-full flex items-center justify-center p-6">
                <div className="max-w-md w-full rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 text-center space-y-4">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    No chat selected
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Create a blank chat thread or ask all models from the
                    Dashboard.
                  </p>
                  <div className="flex items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleCreateEmptyThread()}
                      className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-primary-fg)] cursor-pointer transition-colors"
                    >
                      Create thread
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectView('dashboard')}
                      className="px-4 py-2 rounded-xl text-xs font-medium bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer transition-colors"
                    >
                      Go to Dashboard
                    </button>
                  </div>
                </div>
              </div>
            ) : isComparisonViewOpen && rounds.length > 0 ? (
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
                isSending={isSendingChat}
                sendError={chatError}
                onSendMessage={handleSendChatMessage}
                onRetrySend={handleRetryChatMessage}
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
              onRetryAnswer={handleRetryComparisonCard}
              onSelectAndContinue={handleSelectAndContinueFromComparison}
            />
          )}

          {activeView === 'memory' && (
            <LocalMemoryView
              memories={visibleMemories}
              totalCount={memories.length}
              approvedCount={attachedMemories.length}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              error={memoriesError}
              onRetry={reloadMemories}
              onAddMemory={(label, text, category, privacyLevel) =>
                handleAddMemory(
                  label,
                  text,
                  category,
                  privacyLevel,
                  activeThread?.title ?? 'Workspace',
                  activeThread?.id
                )
              }
              onEditMemory={handleEditMemory}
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

      {activeThread && (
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
      )}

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
