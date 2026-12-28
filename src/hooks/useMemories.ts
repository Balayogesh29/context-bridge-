import { useEffect, useRef, useState } from 'react';
import * as api from '../api';
import { MemoryItem, PrivacyLevel } from '../types';

export function useMemories() {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const requestControllersRef = useRef<Set<AbortController>>(new Set());

  useEffect(() => {
    const controller = new AbortController();
    api
      .getMemories(controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setMemories(loaded);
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

  const attachedMemories = memories.filter((m) => m.attached);

  const handleAddMemory = (
    label: string,
    text: string,
    category: MemoryItem['category'],
    privacyLevel: PrivacyLevel,
    sourceThread: string,
    sourceThreadId?: string
  ) => {
    const controller = trackController();
    void api
      .addMemory(
        { label, text, category, privacyLevel, sourceThread, sourceThreadId },
        controller.signal
      )
      .then((newItem) => {
        if (controller.signal.aborted) return;
        setMemories((prev) => [newItem, ...prev]);
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      })
      .finally(() => releaseController(controller));
  };

  const handleToggleMemoryAttach = (id: string) => {
    const target = memories.find((m) => m.id === id);
    if (!target) return;
    const controller = trackController();
    void api
      .toggleMemoryAttach(id, target.attached, controller.signal)
      .then((nextAttached) => {
        if (controller.signal.aborted) return;
        setMemories((prev) =>
          prev.map((m) => (m.id === id ? { ...m, attached: nextAttached } : m))
        );
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      })
      .finally(() => releaseController(controller));
  };

  const handleChangeMemoryPrivacy = (id: string, level: PrivacyLevel) => {
    const controller = trackController();
    void api
      .changeMemoryPrivacy(id, level, controller.signal)
      .then((nextLevel) => {
        if (controller.signal.aborted) return;
        setMemories((prev) =>
          prev.map((m) => (m.id === id ? { ...m, privacyLevel: nextLevel } : m))
        );
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      })
      .finally(() => releaseController(controller));
  };

  const handleDeleteMemory = (id: string) => {
    const controller = trackController();
    void api
      .deleteMemory(id, controller.signal)
      .then(() => {
        if (controller.signal.aborted) return;
        setMemories((prev) => prev.filter((m) => m.id !== id));
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      })
      .finally(() => releaseController(controller));
  };

  return {
    memories,
    attachedMemories,
    handleAddMemory,
    handleToggleMemoryAttach,
    handleChangeMemoryPrivacy,
    handleDeleteMemory,
  };
}
