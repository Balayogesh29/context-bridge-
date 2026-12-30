import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '../api';
import { ApiTestStatus, ProviderConfig, ProviderId } from '../types';

export function useProviders() {
  const [providers, setProviders] = useState<Record<
    ProviderId,
    ProviderConfig
  > | null>(null);
  const [providersError, setProvidersError] = useState<string | null>(null);
  const [apiKeysDialogOpen, setApiKeysDialogOpen] = useState(false);
  const [apiKeyDialogProvider, setApiKeyDialogProvider] =
    useState<ProviderId>('nvidia');

  const requestControllersRef = useRef<Set<AbortController>>(new Set());

  const fetchProviders = useCallback((signal?: AbortSignal) => {
    setProvidersError(null);
    api
      .getProviders(signal)
      .then((loaded) => {
        if (!signal?.aborted) {
          setProviders(loaded);
          setProvidersError(null);
        }
      })
      .catch((err) => {
        if (!api.isAbortError(err) && !signal?.aborted) {
          setProvidersError(
            err instanceof Error
              ? err.message
              : 'Could not reach the backend server.'
          );
        }
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchProviders(controller.signal);
    return () => {
      controller.abort();
      requestControllersRef.current.forEach((c) => c.abort());
      requestControllersRef.current.clear();
    };
  }, [fetchProviders]);

  const reloadProviders = () => {
    const controller = trackController();
    fetchProviders(controller.signal);
  };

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
  ): Promise<{ ok: boolean; error?: string; selectedModel?: string }> => {
    if (!providers) return { ok: false, error: 'Providers not loaded' };
    const current = providers[id];
    const controller = trackController();
    try {
      const patch = await api.loadProviderModels(id, current, controller.signal);
      if (controller.signal.aborted) return { ok: false };
      setProviders((prev) =>
        prev ? { ...prev, [id]: { ...prev[id], ...patch } } : prev
      );
      return { ok: true, selectedModel: patch.selectedModel };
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
  ): Promise<{ status: ApiTestStatus; message?: string }> => {
    if (!providers) {
      return { status: 'network-timeout', message: 'Providers not loaded.' };
    }
    const p = overridePatch
      ? { ...providers[id], ...overridePatch }
      : providers[id];
    const controller = trackController();
    try {
      const result = await api.testProviderConnection(
        id,
        p,
        controller.signal
      );
      if (controller.signal.aborted) {
        return { status: 'network-timeout' };
      }
      if (result.status === 'ok' && p.requiresKey) {
        setProviders((prev) =>
          prev
            ? { ...prev, [id]: { ...prev[id], status: 'connected' } }
            : prev
        );
      }
      return result;
    } catch (err) {
      if (api.isAbortError(err)) {
        return { status: 'network-timeout' };
      }
      return {
        status: 'network-timeout',
        message:
          err instanceof Error ? err.message : 'Connection test failed.',
      };
    } finally {
      releaseController(controller);
    }
  };

  return {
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
  };
}
