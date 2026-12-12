import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
} from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import {
  buildSignovaSystemPrompt,
  buildSignovaTurnPrompt,
  ConversationTurn,
} from './server/signovaPrompt.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

export const ERR_QUOTA_LIMIT =
  'LOOKS LIKE YOU HAVE LOST YOUR FREE SUBSCRIPTION LOG IN TO GET STARTED WITH UNLIMITED REPLIES';
export const ERR_AI_ISSUE = "LOOKS LIKE THERE'S AN ISSUE ON OUR END";
export const ERR_SYSTEM_BUG = 'SYSTEM HAS FOUND A BUG PLZ TRY AGAIN';

function classifyError(err: unknown, context: 'ai' | 'system' = 'ai'): {
  status: number;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('exceeded')
  ) {
    return { status: 429, message: ERR_QUOTA_LIMIT };
  }

  if (
    context === 'ai' ||
    lower.includes('permission_denied') ||
    lower.includes('api_key') ||
    lower.includes('not_found') ||
    lower.includes('unavailable') ||
    lower.includes('fetch') ||
    lower.includes('network') ||
    lower.includes('400') ||
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('404') ||
    lower.includes('500') ||
    lower.includes('503')
  ) {
    return { status: 502, message: ERR_AI_ISSUE };
  }

  return { status: 500, message: ERR_SYSTEM_BUG };
}

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return key;
}

// Module-scope Gemini SDK clients
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const app = express();
app.use(express.json({ limit: '15mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'signova-voice-bridge' });
});

app.post('/api/signova/voice-turn', async (req, res) => {
  try {
    getApiKey();
    const {
      audioBase64,
      mimeType = 'audio/webm',
      userQuery: providedQuery,
      signHistory = [],
      conversationHistory = [],
    } = req.body as {
      audioBase64?: string;
      mimeType?: string;
      userQuery?: string;
      signHistory?: string[];
      conversationHistory?: ConversationTurn[];
    };

    let userQuery = (providedQuery || '').trim();

    if (!userQuery && audioBase64) {
      const transcribeResp = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            { inlineData: { mimeType, data: audioBase64 } },
            {
              text: 'Transcribe this spoken user query accurately. Return only the spoken words.',
            },
          ],
        },
      });
      userQuery = (transcribeResp.text || '').trim();
    }

    if (!userQuery) {
      return res.status(400).json({ error: ERR_SYSTEM_BUG });
    }

    const systemInstruction = buildSignovaSystemPrompt(signHistory);
    const turnPrompt = buildSignovaTurnPrompt({
      userQuery,
      recentSignHistory: signHistory,
      conversationHistory,
    });

    const textResp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: turnPrompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const replyText =
      (textResp.text || '').trim() ||
      'I am here to help with SignBridge. Could you say that once more?';

    const ttsResp = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: replyText,
              speechMetadata: {
                style: 'Warm, quick, reassuring voice assistant',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Zephyr' },
          },
        },
      },
    });

    const audioOut =
      ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

    res.json({
      transcript: userQuery,
      replyText,
      audioBase64: audioOut || null,
      audioMimeType: 'audio/wav',
    });
  } catch (err: unknown) {
    console.error('[/api/signova/voice-turn] Error:', err);
    const classified = classifyError(err, 'ai');
    res.status(classified.status).json({ error: classified.message });
  }
});

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  if (request.url?.startsWith('/live')) {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  }
});

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

wss.on('connection', (clientWs) => {
  let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  let connecting = false;
  let pendingAudioQueue: string[] = [];

  const startLiveSession = async (initialHistory: string[]) => {
    if (liveSession || connecting) return;
    connecting = true;
    try {
      getApiKey();
      const session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Zephyr' },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: buildSignovaSystemPrompt(initialHistory),
        },
        callbacks: {
          onopen: () => {
            sendJson(clientWs, { type: 'ready' });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.interrupted) {
              sendJson(clientWs, { type: 'interrupted' });
            }
            if (content?.inputTranscription?.text) {
              sendJson(clientWs, {
                type: 'transcript',
                role: 'user',
                text: content.inputTranscription.text,
              });
            }
            if (content?.outputTranscription?.text) {
              sendJson(clientWs, {
                type: 'transcript',
                role: 'model',
                text: content.outputTranscription.text,
              });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendJson(clientWs, {
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }
            if (content?.turnComplete) {
              sendJson(clientWs, { type: 'turn_complete' });
            }
          },
          onerror: (err: unknown) => {
            console.error('[Signova Live] Error:', err);
            const classified = classifyError(err, 'ai');
            sendJson(clientWs, { type: 'error', message: classified.message });
          },
          onclose: () => {
            liveSession = null;
            sendJson(clientWs, { type: 'closed' });
          },
        },
      });

      liveSession = session;
      connecting = false;

      while (pendingAudioQueue.length > 0) {
        const chunk = pendingAudioQueue.shift();
        if (chunk) {
          session.sendRealtimeInput({
            audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      }
    } catch (err: unknown) {
      connecting = false;
      console.error('[Signova Live] Connection failed:', err);
      const classified = classifyError(err, 'ai');
      sendJson(clientWs, { type: 'error', message: classified.message });
    }
  };

  clientWs.on('message', async (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as {
        type: string;
        data?: string;
        text?: string;
        signHistory?: string[];
      };

      if (msg.type === 'init') {
        await startLiveSession(msg.signHistory ?? []);
        return;
      }

      if (msg.type === 'audio' && msg.data) {
        if (!liveSession && !connecting) {
          await startLiveSession([]);
        }
        if (liveSession) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (pendingAudioQueue.length < 32) {
          pendingAudioQueue.push(msg.data);
        }
        return;
      }

      if (msg.type === 'sign_history_update' && Array.isArray(msg.signHistory)) {
        if (liveSession) {
          liveSession.sendContextUpdate({
            systemInstruction: buildSignovaSystemPrompt(msg.signHistory),
          });
        }
        return;
      }

      if (msg.type === 'text_turn' && msg.text) {
        if (!liveSession && !connecting) {
          await startLiveSession(msg.signHistory ?? []);
        }
        if (liveSession) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      }
    } catch (err) {
      console.error('[Signova WS] Runtime bug:', err);
      sendJson(clientWs, { type: 'error', message: ERR_SYSTEM_BUG });
    }
  });

  clientWs.on('close', () => {
    pendingAudioQueue = [];
    if (liveSession) {
      try {
        liveSession.close();
      } catch {
        // Ignore close errors on teardown
      }
      liveSession = null;
    }
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Signova server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
