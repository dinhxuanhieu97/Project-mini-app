import { useEffect, useRef } from 'react';
import type { PlatformSepayStatus } from './SepayGuide';

type Status = PlatformSepayStatus['state'] | undefined;
const interval = 30_000;
const duration = 10 * 60_000;

export function watchSepay(win: EventTarget, doc: EventTarget & { visibilityState: string }) {
  let deadline = Date.now() + duration;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let status: Status;
  let refresh: () => void;
  let expired = false;
  let returned = false;

  function schedule() {
    clearTimeout(timer);
    if (expired || !status || status === 'ok' || doc.visibilityState !== 'visible' ||
        Date.now() + interval >= deadline) return;
    timer = setTimeout(() => {
      if (doc.visibilityState !== 'visible' || Date.now() >= deadline) return;
      refresh();
      schedule();
    }, interval);
  }

  function leave() {
    returned = false;
  }

  function resume() {
    if (doc.visibilityState !== 'visible') {
      leave();
      clearTimeout(timer);
      return;
    }
    // focus và visibilitychange có thể cùng báo một lần quay lại.
    if (returned) return;
    returned = true;
    deadline = Date.now() + duration;
    if (status) refresh();
    schedule();
  }

  function stop() {
    expired = true;
    clearTimeout(timer);
    win.removeEventListener('focus', resume);
    win.removeEventListener('blur', leave);
    win.removeEventListener('expired', stop);
    doc.removeEventListener('visibilitychange', resume);
  }

  win.addEventListener('focus', resume);
  win.addEventListener('blur', leave);
  win.addEventListener('expired', stop);
  doc.addEventListener('visibilitychange', resume);
  return {
    update(next: Status, reload: () => void) {
      status = next;
      refresh = reload;
      schedule();
    },
    stop,
  };
}

export function useSepayRefresh(status: Status, refresh: () => void) {
  const watcher = useRef<ReturnType<typeof watchSepay> | null>(null);
  useEffect(() => {
    const active = watchSepay(window, document);
    watcher.current = active;
    return active.stop;
  }, []);
  useEffect(() => watcher.current?.update(status, refresh), [status, refresh]);
}
