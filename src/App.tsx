import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, SlidersHorizontal, X } from 'lucide-react';
import { ResonanceOrb } from './components/ResonanceOrb';
import { SignovaGenieWidget } from './components/SignovaGenieWidget';
import { SignBridgeDrawer } from './components/SignBridgeDrawer';
import { useSignovaVoice } from './hooks/useSignovaVoice';
import {
  extractRecentSignLines,
  observeSignBridgeDom,
} from './utils/signHistoryExtractor';
import { ONE_HANDED, TWO_HANDED } from './data/twoHandedDataset';

const QUICK_ONE_HAND = ['11111', '00010', '10010', '10101', '00001', '00000'];
const QUICK_TWO_HAND = ['0010100001', '0111000000', '0011001001', '1111111111'];

export default function App() {
  const [aiMode, setAiMode] = useState(false);
  const [domSelector, setDomSelector] = useState('#signbridge-event-log');
  const [simulatedLog, setSimulatedLog] = useState<string[]>([
    '11111 -> HELLO',
    '0010100001 -> I need water',
  ]);
  const [extractedHistory, setExtractedHistory] = useState<string[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const domSelectorRef = useRef(domSelector);
  const aiModeRef = useRef(aiMode);

  useEffect(() => {
    domSelectorRef.current = domSelector;
  }, [domSelector]);

  useEffect(() => {
    aiModeRef.current = aiMode;
  }, [aiMode]);

  const getLatestSignHistory = useCallback(() => {
    return extractRecentSignLines(domSelectorRef.current);
  }, []);

  const {
    status,
    muted,
    errorMessage,
    startSession,
    stopSession,
    toggleSession,
    toggleMute,
    sendSignHistoryUpdate,
    getAudioLevels,
  } = useSignovaVoice({
    getSignHistory: getLatestSignHistory,
  });

  // Automatically watch SignBridge DOM output & postMessage updates
  useEffect(() => {
    return observeSignBridgeDom(domSelector, (lines) => {
      setExtractedHistory(lines);
      sendSignHistoryUpdate(lines);
    });
  }, [domSelector, sendSignHistoryUpdate]);

  const enterAiMode = useCallback(() => {
    const fresh = extractRecentSignLines(domSelectorRef.current);
    setExtractedHistory(fresh);
    setAiMode(true);
    void startSession();
  }, [startSession]);

  const exitAiMode = useCallback(() => {
    stopSession();
    setAiMode(false);
  }, [stopSession]);

  const handleRobotClick = useCallback(() => {
    if (!aiModeRef.current) {
      enterAiMode();
    } else {
      exitAiMode();
    }
  }, [enterAiMode, exitAiMode]);

  const appendSign = useCallback((code: string, phrase: string) => {
    const stamp = new Date().toLocaleTimeString([], {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setSimulatedLog((prev) => [...prev.slice(-24), `[${stamp}] ${code} -> ${phrase}`]);
  }, []);

  const isSessionActive =
    status === 'connecting' || status === 'listening' || status === 'speaking';

  const statusLabel =
    status === 'connecting'
      ? 'Connecting'
      : status === 'listening'
        ? muted
          ? 'Muted'
          : 'Listening'
        : status === 'speaking'
          ? 'Speaking'
          : status === 'error'
            ? errorMessage || "LOOKS LIKE THERE'S AN ISSUE ON OUR END"
            : 'Tap orb to speak';

  return (
    <div className="relative min-h-screen w-full bg-[#050608] text-white flex flex-col justify-between overflow-hidden select-none">
      {/* Subtle radial neon-green ambient field */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(34,255,102,0.08),transparent_58%)]"
      />

      {/* SignBridge Home Page View */}
      {!aiMode && (
        <>
          <header className="relative z-20 flex items-center justify-between gap-6 px-6 py-5 border-b border-white/10">
            <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
              <span className="text-base font-bold tracking-wider text-white">
                SignBridge
              </span>
              <span className="text-xs text-[#22FF66]">·</span>
              <span className="text-xs text-white/55">
                Sign Language Analyzer
              </span>
            </div>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-white/80 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#22FF66]" />
              <span>Bridge</span>
            </button>
          </header>

          <main className="relative z-10 flex-1 max-w-4xl w-full mx-auto px-6 py-10 flex flex-col justify-center gap-8">
            <section className="space-y-3">
              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
                Live Sign Output Feed
              </h1>
              <p className="text-xs sm:text-sm text-white/60 max-w-xl leading-relaxed">
                Tap the floating <span className="font-signova text-[11px] text-[#22FF66]">Signova</span> genie robot in the bottom-right corner anytime to open AI Voice Mode with your recent signs loaded automatically.
              </p>
            </section>

            {/* Real DOM Event Log read automatically by Signova */}
            <section className="rounded-xl border border-white/10 bg-[#0A0D0C] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="text-xs font-semibold tracking-wider text-white/80">
                  Detected Sign History
                </span>
                <button
                  type="button"
                  onClick={enterAiMode}
                  className="px-3 py-1.5 rounded-md bg-[#22FF66] text-[#050608] text-xs font-bold hover:bg-[#3bff7a] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Open Signova AI
                </button>
              </div>

              <div
                id="signbridge-event-log"
                className="font-mono text-xs text-[#22FF66] space-y-1.5 max-h-40 overflow-y-auto"
              >
                {simulatedLog.length === 0 ? (
                  <p className="text-white/35">Waiting for hand gestures...</p>
                ) : (
                  simulatedLog.map((line, i) => (
                    <div key={i} className="leading-relaxed">
                      {line}
                    </div>
                  ))
                )}
              </div>

              <div className="pt-3 border-t border-white/10 space-y-2.5">
                <div className="text-[11px] text-white/50">
                  Quick Gesture Test (1-Handed 5-bit & 2-Handed 10-bit)
                </div>
                <div className="flex flex-wrap gap-2">
                  {QUICK_ONE_HAND.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => appendSign(code, ONE_HANDED[code])}
                      className="px-2.5 py-1.5 rounded-md border border-white/10 bg-white/[0.03] hover:border-[#22FF66]/60 hover:text-[#22FF66] text-[11px] text-white/85 transition-colors cursor-pointer"
                    >
                      {ONE_HANDED[code]}
                    </button>
                  ))}
                  {QUICK_TWO_HAND.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => appendSign(code, TWO_HANDED[code])}
                      className="px-2.5 py-1.5 rounded-md border border-white/10 bg-white/[0.03] hover:border-[#22FF66]/60 hover:text-[#22FF66] text-[11px] text-white/85 transition-colors cursor-pointer"
                    >
                      {TWO_HANDED[code]}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </main>

          <footer className="relative z-10 px-6 py-4 text-[11px] text-white/40 flex items-center justify-between">
            <span>SignBridge Core</span>
            <span>32 1-Hand · 1,024 2-Hand Gestures</span>
          </footer>
        </>
      )}

      {/* AI Mode Overlay Dashboard (Hidden Text, Voice-Only Resonance Orb + Cross Exit Button) */}
      {aiMode && (
        <div
          role="dialog"
          aria-label="Signova Voice AI Mode"
          className="fixed inset-0 z-30 bg-[#050608] flex flex-col justify-between overflow-hidden"
        >
          {/* Keep the SignBridge DOM log mounted silently while in AI mode so live updates keep flowing */}
          <div id="signbridge-event-log" className="sr-only" aria-hidden="true">
            {simulatedLog.join('\n')}
          </div>

          <header className="relative z-20 flex items-center justify-between gap-6 px-6 py-5">
            <span className="font-signova text-sm sm:text-base tracking-wider text-[#22FF66] whitespace-nowrap shrink-0">
              Signova
            </span>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open SignBridge event log bridge"
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-white/75 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#22FF66]" />
                <span className="hidden sm:inline">Bridge</span>
              </button>

              <button
                type="button"
                onClick={exitAiMode}
                aria-label="Exit AI mode and return to home page"
                className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-white/20 bg-white/[0.04] hover:bg-white/15 hover:border-white/40 text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </header>

          <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 pb-12">
            <ResonanceOrb
              status={status}
              muted={muted}
              getAudioLevels={getAudioLevels}
              onToggle={toggleSession}
            />

            <div className="mt-6 flex flex-col items-center gap-4 min-h-[84px]">
              <p
                className={`text-xs sm:text-sm font-medium tracking-wider text-center max-w-md px-4 transition-colors ${
                  status === 'error'
                    ? 'text-rose-400'
                    : status === 'speaking' || status === 'listening'
                      ? 'text-[#22FF66]'
                      : 'text-white/65'
                }`}
              >
                {statusLabel}
              </p>

              {isSessionActive && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      muted
                        ? 'bg-white/10 border-white/25 text-white'
                        : 'bg-white/[0.04] border-white/15 text-white/85 hover:bg-white/10'
                    }`}
                  >
                    {muted ? (
                      <>
                        <MicOff className="w-3.5 h-3.5 text-rose-400" />
                        <span>Unmute</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5 text-[#22FF66]" />
                        <span>Mute</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={stopSession}
                    aria-label="Stop voice stream"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-white/15 bg-white/[0.04] text-white/80 hover:text-white hover:border-rose-400/50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                    <span>Stop</span>
                  </button>
                </div>
              )}
            </div>
          </main>
        </div>
      )}

      {/* Floating Draggable & Clickable Signova Genie Robot Widget */}
      <SignovaGenieWidget status={status} onActivate={handleRobotClick} />

      {/* Collapsible SignBridge Event Log Bridge & Simulator Drawer */}
      <SignBridgeDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        selector={domSelector}
        onSelectorChange={setDomSelector}
        logLines={extractedHistory}
        onAppendSignLog={(line) =>
          setSimulatedLog((prev) => [...prev.slice(-24), line])
        }
        onClearSignLog={() => setSimulatedLog([])}
      />
    </div>
  );
}
