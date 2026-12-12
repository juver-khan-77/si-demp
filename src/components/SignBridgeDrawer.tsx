import { useMemo, useState } from 'react';
import { X, Plus, Trash2, Check, Copy } from 'lucide-react';
import {
  ONE_HANDED,
  TWO_HANDED,
  formatFingerBreakdown,
  lookupSignCode,
} from '../data/twoHandedDataset';

interface SignBridgeDrawerProps {
  open: boolean;
  onClose: () => void;
  selector: string;
  onSelectorChange: (next: string) => void;
  logLines: string[];
  onAppendSignLog: (line: string) => void;
  onClearSignLog: () => void;
}

const ONE_HAND_SAMPLES = ['11111', '00010', '10010', '10101', '00001', '00000'];
const TWO_HAND_SAMPLES = [
  '0010100001',
  '0111000000',
  '0011001001',
  '0100000001',
  '0101011110',
  '1111111111',
];

export function SignBridgeDrawer({
  open,
  onClose,
  selector,
  onSelectorChange,
  logLines,
  onAppendSignLog,
  onClearSignLog,
}: SignBridgeDrawerProps) {
  const [handMode, setHandMode] = useState<'one' | 'two'>('one');
  const [oneBits, setOneBits] = useState('00010');
  const [twoBits, setTwoBits] = useState('0010100001');
  const [copied, setCopied] = useState(false);

  const activeBits = handMode === 'one' ? oneBits : twoBits;
  const decodedPhrase = useMemo(
    () => lookupSignCode(activeBits) || 'Unknown',
    [activeBits]
  );
  const fingerBreakdown = useMemo(
    () => formatFingerBreakdown(activeBits),
    [activeBits]
  );

  if (!open) return null;

  const toggleBit = (index: number) => {
    const chars = activeBits.split('');
    chars[index] = chars[index] === '1' ? '0' : '1';
    const next = chars.join('');
    if (handMode === 'one') setOneBits(next);
    else setTwoBits(next);
  };

  const handleEmitCode = (code: string) => {
    const phrase = lookupSignCode(code) || 'Unknown';
    const stamp = new Date().toLocaleTimeString([], {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    onAppendSignLog(`[${stamp}] ${code} -> ${phrase}`);
  };

  const handleCopySnippet = async () => {
    const snippet = `window.postMessage({ type: 'SIGNBRIDGE_LOG_UPDATE', line: '00010 -> PLEASE HELP' }, '*');`;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in sandbox
    }
  };

  const samples = handMode === 'one' ? ONE_HAND_SAMPLES : TWO_HAND_SAMPLES;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full bg-[#0A0D0C] border-l border-white/10 text-white flex flex-col overflow-y-auto p-6 gap-6"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-white">
              SignBridge Event Log Bridge
            </h2>
            <p className="text-xs text-white/55 mt-1">
              Auto-extracted into Signova voice context
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <section className="space-y-2">
          <label
            htmlFor="dom-selector-input"
            className="block text-xs font-medium text-white/75"
          >
            Target DOM Selector
          </label>
          <input
            id="dom-selector-input"
            type="text"
            value={selector}
            onChange={(e) => onSelectorChange(e.target.value)}
            placeholder="#signbridge-event-log"
            className="w-full rounded-lg bg-[#050608] border border-white/15 px-3 py-2 text-xs font-mono text-[#22FF66] focus:outline-none focus:border-[#22FF66]"
          />
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#050608] border border-white/10">
              <button
                type="button"
                onClick={() => setHandMode('one')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  handMode === 'one'
                    ? 'bg-[#22FF66] text-[#050608]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                1-Hand (5-bit)
              </button>
              <button
                type="button"
                onClick={() => setHandMode('two')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  handMode === 'two'
                    ? 'bg-[#22FF66] text-[#050608]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                2-Hand (10-bit)
              </button>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#22FF66]">
              {activeBits}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {activeBits.split('').map((bit, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => toggleBit(idx)}
                className={`py-2 rounded-md text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                  bit === '1'
                    ? 'bg-[#22FF66]/15 border-[#22FF66]/60 text-[#22FF66]'
                    : 'bg-[#050608] border-white/15 text-white/60 hover:text-white'
                }`}
              >
                {handMode === 'one'
                  ? `F${idx + 1}`
                  : idx < 5
                    ? `L${idx + 1}`
                    : `R${idx - 4}`}
                :{bit}
              </button>
            ))}
          </div>

          <div className="rounded-lg bg-[#050608] border border-white/10 p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {decodedPhrase}
              </div>
              <div className="text-[11px] font-mono text-white/45 truncate mt-0.5">
                {fingerBreakdown}
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleEmitCode(activeBits)}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#22FF66] text-[#050608] text-xs font-semibold hover:bg-[#3bff7a] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Sign
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {samples.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => {
                  if (handMode === 'one') setOneBits(code);
                  else setTwoBits(code);
                  handleEmitCode(code);
                }}
                className="px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-white/85 transition-colors cursor-pointer"
              >
                {handMode === 'one' ? ONE_HANDED[code] : TWO_HANDED[code]}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-2 flex-1 min-h-[140px] flex flex-col">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-white/75">
              Extracted Recent Lines ({logLines.length})
            </span>
            <button
              type="button"
              onClick={onClearSignLog}
              className="inline-flex items-center gap-1 text-xs text-white/55 hover:text-white transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
          </div>

          <div className="flex-1 rounded-lg bg-[#050608] border border-white/10 p-3 font-mono text-xs text-[#22FF66]/90 overflow-y-auto space-y-1.5">
            {logLines.length === 0 ? (
              <p className="text-white/35">
                No lines detected yet. Emit a sign above or stream from
                SignBridge.
              </p>
            ) : (
              logLines.map((line, i) => (
                <div key={i} className="leading-relaxed break-words">
                  {line}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="pt-2 border-t border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-white/75">
              SignBridge postMessage Bridge
            </span>
            <button
              type="button"
              onClick={handleCopySnippet}
              className="inline-flex items-center gap-1 text-xs text-[#22FF66] hover:text-white transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy
                </>
              )}
            </button>
          </div>
          <pre className="rounded-lg bg-[#050608] border border-white/10 p-2.5 text-[11px] font-mono text-white/70 overflow-x-auto">
            {`window.postMessage({\n  type: 'SIGNBRIDGE_LOG_UPDATE',\n  line: '00010 -> PLEASE HELP'\n}, '*');`}
          </pre>
        </section>
      </aside>
    </div>
  );
}
