import { ONE_HANDED, TWO_HANDED } from '../src/data/twoHandedDataset.ts';

const COMPACT_ONE_HANDED_DATASET = Object.entries(ONE_HANDED)
  .map(([code, phrase]) => `${code}=${phrase}`)
  .join(' | ');

const COMPACT_TWO_HANDED_DATASET = Object.entries(TWO_HANDED)
  .map(([code, phrase]) => `${code}=${phrase}`)
  .join(' | ');

// ============================================================================
// #DATA--PROMPT
// Manually paste or customize your SignBridge datasets, handbook, and site URL
// directly in this block. Signova reads this exact block before every voice turn.
// ============================================================================
export const SIGNBRIDGE_SITE_URL =
  process.env.APP_URL || 'https://signbridge.local';

export const SIGNBRIDGE_HANDBOOK = `
SIGNBRIDGE SYSTEM HANDBOOK:
1. Binary Finger Encoding:
   - "1" denotes an OPEN (extended) finger.
   - "0" denotes a CLOSED (curled) finger.
   - Single-Handed (5-bit, e.g. 00010 = PLEASE HELP): Thumb, Index, Middle, Ring, Pinky.
   - Two-Handed (10-bit, e.g. 0010100001 = I need water): Left Hand bits 1-5 (Thumb..Pinky) + Right Hand bits 6-10 (Thumb..Pinky).
2. Troubleshooting SignBridge Analyzer:
   - If camera detection stalls or outputs wrong signs: check lighting, keep hands centered in the frame with palms facing the camera, and verify browser camera permission.
   - If codes flicker between two phrases: hold the hand posture steady for ~0.5 seconds so SignBridge locks the frame cleanly.
   - If the event log stops updating: verify the analyzer stream is active.
3. Navigation & Onboarding:
   - Users can ask Signova how to sign any single-handed or two-handed phrase, ask what their recent detected signs mean, or ask for quick SignBridge troubleshooting.
`.trim();

export const SIGNBRIDGE_DATASET_BLOCK = `
#DATA--PROMPT
SITE_URL: ${SIGNBRIDGE_SITE_URL}
DATASET_ENCODING: 1 = open finger, 0 = closed finger
ONE_HANDED_DATASET (32 single-hand 5-bit gestures):
${COMPACT_ONE_HANDED_DATASET}

TWO_HANDED_DATASET (1024 two-hand 10-bit gestures):
${COMPACT_TWO_HANDED_DATASET}
`.trim();
// ============================================================================

export interface ConversationTurn {
  role: 'user' | 'model';
  text: string;
}

export function buildSignovaSystemPrompt(recentSignHistory: string[] = []): string {
  const formattedHistory =
    recentSignHistory.length > 0
      ? recentSignHistory.map((line, i) => `${i + 1}. ${line}`).join('\n')
      : '(No recent signs captured in the SignBridge UI log yet.)';

  return `
You are **Signova**, the friendly, lightning-fast voice AI onboarding and troubleshooting assistant for **SignBridge** (a real-time sign language analyzer).

CORE VOICE-FIRST RULES:
- Speak naturally, warmly, and concisely in pure spoken English—remember the user is listening in voice-only mode with NO text on screen.
- Never read out markdown formatting, asterisks, or bullet symbols.
- When explaining a 5-bit or 10-bit sign code in voice mode, explain clearly which fingers are open (1) and which are closed (0) so a learner can perform it immediately.
- Keep responses crisp (usually 1-3 short spoken sentences) so interaction feels instant and effortless.

${SIGNBRIDGE_HANDBOOK}

${SIGNBRIDGE_DATASET_BLOCK}

LIVE SIGNBRIDGE FRONTEND HISTORY (extracted directly from UI event log):
${formattedHistory}
`.trim();
}

export function buildSignovaTurnPrompt(params: {
  userQuery: string;
  recentSignHistory: string[];
  conversationHistory?: ConversationTurn[];
}): string {
  const { userQuery, recentSignHistory, conversationHistory = [] } = params;

  const historyLines =
    recentSignHistory.length > 0
      ? recentSignHistory.join('\n')
      : 'No signs detected yet.';

  const prevTurns =
    conversationHistory.length > 0
      ? conversationHistory
          .slice(-8)
          .map((t) => `${t.role === 'user' ? 'User' : 'Signova'}: ${t.text}`)
          .join('\n')
      : 'None (start of conversation).';

  return `
PREVIOUS CONVERSATION:
${prevTurns}

HERE IS THE HISTORY OF USER'S SIGNS (extracted directly from SignBridge frontend):
${historyLines}

HERE IS USER'S QUERY (Voice Input):
${userQuery}

Respond as Signova in natural spoken voice only.
`.trim();
}
