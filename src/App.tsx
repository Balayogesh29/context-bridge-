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
    attachedMemories,
    handleAddMemory,
    handleToggleMemoryAttach,
    handleChangeMemoryPrivacy,
    handleDeleteMemory,
  } = useMemories();

  const {
    threads,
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
    attachedMemories,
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

  if (!providers || !activeThread) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-primary)]" />
        <p className="text-xs font-medium text-[var(--text-secondary)]">
          Loading workspace...
        </p>
      </div>
    );
  }

  const activeProvider = activeThread.activeProviderId;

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
          onBackToDashboard={() => handleSelectView('dashboard')}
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
              onRetryAnswer={handleRetryDashboardCard}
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
              memories={memories}
              onAddMemory={(label, text, category, privacyLevel) =>
                handleAddMemory(
                  label,
                  text,
                  category,
                  privacyLevel,
                  activeThread.title,
                  activeThread.id
                )
              }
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
