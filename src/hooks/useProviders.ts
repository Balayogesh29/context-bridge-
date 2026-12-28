import { useEffect, useRef, useState } from 'react';
import * as api from '../api';
import { ApiTestStatus, ProviderConfig, ProviderId } from '../types';

export function useProviders() {
  const [providers, setProviders] = useState<Record<
    ProviderId,
    ProviderConfig
  > | null>(null);
  const [apiKeysDialogOpen, setApiKeysDialogOpen] = useState(false);
  const [apiKeyDialogProvider, setApiKeyDialogProvider] =
    useState<ProviderId>('nvidia');

  const requestControllersRef = useRef<Set<AbortController>>(new Set());

  useEffect(() => {
    const controller = new AbortController();
    api
      .getProviders(controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setProviders(loaded);
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      });
    return () => {
      controller.abort();
      requestControllersRef.current.forEach((c) => c.abort());
      requestControllersRef.current.clear();
    };
  }, []);

  const trackController = (): AbortController => {
    const controller = new AbortController();
    requestControllersRef.current.add(controller);
    return controller;
  };

  const releaseController = (controller: AbortController) => {
    requestControllersRef.current.delete(controller);
  };

  const handleOpenAddKeyForProvider = (providerId: ProviderId) => {
    setApiKeyDialogProvider(providerId);
    setApiKeysDialogOpen(true);
  };

  const handleUpdateProvider = async (
    id: ProviderId,
    patch: Partial<ProviderConfig> & { apiKey?: string }
  ): Promise<Partial<ProviderConfig> | null> => {
    const controller = trackController();
    try {
      const applied = await api.updateProvider(id, patch, controller.signal);
      if (controller.signal.aborted) return null;
      setProviders((prev) =>
        prev ? { ...prev, [id]: { ...prev[id], ...applied } } : prev
      );
      return applied;
    } catch (err) {
      if (api.isAbortError(err)) return null;
      throw err;
    } finally {
      releaseController(controller);
    }
  };

  const handleLoadModels = async (
    id: ProviderId
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!providers) return { ok: false, error: 'Providers not loaded' };
    const current = providers[id];
    const controller = trackController();
    try {
      const patch = await api.loadProviderModels(id, current, controller.signal);
      if (controller.signal.aborted) return { ok: false };
      setProviders((prev) =>
        prev ? { ...prev, [id]: { ...prev[id], ...patch } } : prev
      );
      return { ok: true };
    } catch (err) {
      if (api.isAbortError(err)) return { ok: false };
      const message =
        err instanceof Error ? err.message : 'Failed to load models.';
      return { ok: false, error: message };
    } finally {
      releaseController(controller);
    }
  };

  const handleTestProvider = async (
    id: ProviderId,
    overridePatch?: Partial<ProviderConfig>
  ): Promise<ApiTestStatus> => {
    if (!providers) return 'network-timeout';
    const p = overridePatch
      ? { ...providers[id], ...overridePatch }
      : providers[id];
    const controller = trackController();
    try {
      const status = await api.testProviderConnection(id, p, controller.signal);
      if (controller.signal.aborted) return 'network-timeout';
      if (status === 'ok' && p.requiresKey) {
        void handleUpdateProvider(id, { status: 'connected' });
      }
      return status;
    } catch (err) {
      if (api.isAbortError(err)) return 'network-timeout';
      return 'network-timeout';
    } finally {
      releaseController(controller);
    }
  };

  return {
    providers,
    apiKeysDialogOpen,
    setApiKeysDialogOpen,
    apiKeyDialogProvider,
    handleOpenAddKeyForProvider,
    handleUpdateProvider,
    handleLoadModels,
    handleTestProvider,
  };
}
