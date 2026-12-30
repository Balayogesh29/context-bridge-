import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '../api';
import { MemoryItem, PrivacyLevel } from '../types';

export function useMemories() {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [searchResults, setSearchResults] = useState<MemoryItem[] | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [memoriesError, setMemoriesError] = useState<string | null>(null);
  const requestControllersRef = useRef<Set<AbortController>>(new Set());

  const trackController = (): AbortController => {
    const controller = new AbortController();
    requestControllersRef.current.add(controller);
    return controller;
  };

  const releaseController = (controller: AbortController) => {
    requestControllersRef.current.delete(controller);
  };

  const fetchMemories = useCallback((signal?: AbortSignal) => {
    setMemoriesError(null);
    api
      .getMemories(signal)
      .then((loaded) => {
        if (!signal?.aborted) {
          setMemories(loaded);
        }
      })
      .catch((err) => {
        if (!api.isAbortError(err) && !signal?.aborted) {
          setMemoriesError(
            err instanceof Error ? err.message : 'Failed to load memories.'
          );
        }
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchMemories(controller.signal);
    return () => {
      controller.abort();
      requestControllersRef.current.forEach((c) => c.abort());
      requestControllersRef.current.clear();
    };
  }, [fetchMemories]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api
        .searchMemories(trimmed, controller.signal)
        .then((hits) => {
          if (!controller.signal.aborted) {
            setSearchResults(hits);
            setMemoriesError(null);
          }
        })
        .catch((err) => {
          if (!api.isAbortError(err) && !controller.signal.aborted) {
            setMemoriesError(
              err instanceof Error ? err.message : 'Memory search failed.'
            );
          }
        });
    }, 150);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const reloadMemories = () => {
    const controller = trackController();
    fetchMemories(controller.signal);
  };

  const attachedMemories = memories.filter(
    (m) => m.status === 'approved' || m.attached
  );

  const applyUpdatedItem = (updated: MemoryItem) => {
    setMemories((prev) =>
      prev.map((m) => (m.id === updated.id ? updated : m))
    );
    setSearchResults((prev) =>
      prev ? prev.map((m) => (m.id === updated.id ? updated : m)) : prev
    );
  };

  const handleAddMemory = async (
    label: string,
    text: string,
    category: MemoryItem['category'],
    privacyLevel: PrivacyLevel,
    sourceThread: string,
    sourceThreadId?: string
  ): Promise<boolean> => {
    const controller = trackController();
    setMemoriesError(null);
    try {
      const newItem = await api.addMemory(
        { label, text, category, privacyLevel, sourceThread, sourceThreadId },
        controller.signal
      );
      if (controller.signal.aborted) return false;
      setMemories((prev) => [newItem, ...prev]);
      if (searchQuery.trim()) {
        const refreshed = await api.searchMemories(
          searchQuery,
          controller.signal
        );
        if (!controller.signal.aborted) {
          setSearchResults(refreshed);
        }
      }
      return true;
    } catch (err) {
      if (!api.isAbortError(err)) {
        setMemoriesError(
          err instanceof Error ? err.message : 'Failed to add memory.'
        );
      }
      return false;
    } finally {
      releaseController(controller);
    }
  };

  const handleEditMemory = async (
    id: string,
    patch: { label?: string; text?: string }
  ): Promise<boolean> => {
    const controller = trackController();
    setMemoriesError(null);
    try {
      const updated = await api.editMemory(id, patch, controller.signal);
      if (controller.signal.aborted) return false;
      applyUpdatedItem(updated);
      if (searchQuery.trim()) {
        const refreshed = await api.searchMemories(
          searchQuery,
          controller.signal
        );
        if (!controller.signal.aborted) {
          setSearchResults(refreshed);
        }
      }
      return true;
    } catch (err) {
      if (!api.isAbortError(err)) {
        setMemoriesError(
          err instanceof Error ? err.message : 'Failed to update memory.'
        );
      }
      return false;
    } finally {
      releaseController(controller);
    }
  };

  const handleToggleMemoryAttach = (id: string) => {
    const target =
      memories.find((m) => m.id === id) ??
      searchResults?.find((m) => m.id === id);
    if (!target) return;
    const controller = trackController();
    setMemoriesError(null);
    void api
      .toggleMemoryAttach(id, target.attached, controller.signal)
      .then((updated) => {
        if (!controller.signal.aborted) {
          applyUpdatedItem(updated);
        }
      })
      .catch((err) => {
        if (!api.isAbortError(err)) {
          setMemoriesError(
            err instanceof Error ? err.message : 'Failed to update status.'
          );
        }
      })
      .finally(() => releaseController(controller));
  };

  const handleChangeMemoryPrivacy = (id: string, level: PrivacyLevel) => {
    const controller = trackController();
    setMemoriesError(null);
    void api
      .changeMemoryPrivacy(id, level, controller.signal)
      .then((updated) => {
        if (!controller.signal.aborted) {
          applyUpdatedItem(updated);
        }
      })
      .catch((err) => {
        if (!api.isAbortError(err)) {
          setMemoriesError(
            err instanceof Error ? err.message : 'Failed to update privacy.'
          );
        }
      })
      .finally(() => releaseController(controller));
  };

  const handleDeleteMemory = (id: string) => {
    const controller = trackController();
    setMemoriesError(null);
    void api
      .deleteMemory(id, controller.signal)
      .then(() => {
        if (controller.signal.aborted) return;
        setMemories((prev) => prev.filter((m) => m.id !== id));
        setSearchResults((prev) =>
          prev ? prev.filter((m) => m.id !== id) : prev
        );
      })
      .catch((err) => {
        if (!api.isAbortError(err)) {
          setMemoriesError(
            err instanceof Error ? err.message : 'Failed to delete memory.'
          );
        }
      })
      .finally(() => releaseController(controller));
  };

  return {
    memories,
    visibleMemories: searchResults ?? memories,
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
  };
}
