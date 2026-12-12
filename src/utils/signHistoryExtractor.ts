import { lookupSignCode } from '../data/twoHandedDataset';

export const DEFAULT_SIGNBRIDGE_SELECTORS = [
  '#signbridge-event-log',
  '#sign-history',
  '#event-log',
  '[data-signbridge-log]',
  '.signbridge-output',
  '.sign-output',
];

function enrichLineWithDataset(rawLine: string): string {
  const trimmed = rawLine.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\b([01]{10}|[01]{5})\b/);
  if (match) {
    const code = match[1];
    const phrase = lookupSignCode(code);
    if (phrase && !trimmed.toLowerCase().includes(phrase.toLowerCase())) {
      return `${trimmed} -> "${phrase}"`;
    }
  }
  return trimmed;
}

export function extractRecentSignLines(
  customSelector?: string,
  maxLines = 12
): string[] {
  if (typeof document === 'undefined') return [];

  const selectors = customSelector
    ? [customSelector, ...DEFAULT_SIGNBRIDGE_SELECTORS]
    : DEFAULT_SIGNBRIDGE_SELECTORS;

  const collected: string[] = [];
  const seen = new Set<string>();

  for (const sel of selectors) {
    try {
      const elements = document.querySelectorAll(sel);
      elements.forEach((el) => {
        const text =
          el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement
            ? el.value
            : el.textContent || '';
        const lines = text
          .split(/\r?\n/)
          .map((l) => enrichLineWithDataset(l))
          .filter(Boolean);
        for (const line of lines) {
          if (!seen.has(line)) {
            seen.add(line);
            collected.push(line);
          }
        }
      });
    } catch {
      // Ignore invalid user-supplied CSS selector
    }
  }

  // Also read optional global bridge array if SignBridge host scripts populate it
  const win = window as unknown as { __SIGNBRIDGE_LOG__?: unknown };
  if (Array.isArray(win.__SIGNBRIDGE_LOG__)) {
    for (const item of win.__SIGNBRIDGE_LOG__) {
      const line = enrichLineWithDataset(String(item ?? ''));
      if (line && !seen.has(line)) {
        seen.add(line);
        collected.push(line);
      }
    }
  }

  return collected.slice(-maxLines);
}

export function observeSignBridgeDom(
  customSelector: string | undefined,
  onHistoryChange: (lines: string[]) => void
): () => void {
  if (typeof document === 'undefined') return () => {};

  let lastSerialized = '';
  const emitIfChanged = () => {
    const lines = extractRecentSignLines(customSelector);
    const serialized = lines.join('\n');
    if (serialized !== lastSerialized) {
      lastSerialized = serialized;
      onHistoryChange(lines);
    }
  };

  const observer = new MutationObserver(() => {
    emitIfChanged();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  const handleMessage = (event: MessageEvent) => {
    const data = event.data as
      | { type?: string; lines?: unknown[]; line?: string }
      | undefined;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'SIGNBRIDGE_LOG_UPDATE') {
      const win = window as unknown as { __SIGNBRIDGE_LOG__?: string[] };
      if (!Array.isArray(win.__SIGNBRIDGE_LOG__)) {
        win.__SIGNBRIDGE_LOG__ = [];
      }
      if (Array.isArray(data.lines)) {
        win.__SIGNBRIDGE_LOG__ = data.lines.map((l) => String(l));
      } else if (typeof data.line === 'string') {
        win.__SIGNBRIDGE_LOG__.push(data.line);
      }
      emitIfChanged();
    }
  };

  window.addEventListener('message', handleMessage);
  emitIfChanged();

  return () => {
    observer.disconnect();
    window.removeEventListener('message', handleMessage);
  };
}
