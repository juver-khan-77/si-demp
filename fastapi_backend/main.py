import base64
import json
import os
from typing import List, Optional

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel

# ==============================================================================
# PASTE YOUR ORIGINAL GEMINI API KEY BELOW IN PLACE OF "GEMINI----KEY"
# (Or set the GEMINI_API_KEY environment variable on your server)
# ==============================================================================
API_KEY = os.getenv("GEMINI_API_KEY", "GEMINI----KEY")  # <-- REPLACE "GEMINI----KEY" WITH YOUR ORIGINAL GEMINI API KEY

ERR_QUOTA_LIMIT = (
    "LOOKS LIKE YOU HAVE LOST YOUR FREE SUBSCRIPTION LOG IN TO GET STARTED WITH UNLIMITED REPLIES"
)
ERR_AI_ISSUE = "LOOKS LIKE THERE'S AN ISSUE ON OUR END"
ERR_SYSTEM_BUG = "SYSTEM HAS FOUND A BUG PLZ TRY AGAIN"


def classify_error(err: Exception) -> str:
    msg = str(err).lower()
    if any(k in msg for k in ("429", "resource_exhausted", "quota", "rate limit", "exceeded")):
        return ERR_QUOTA_LIMIT
    if any(k in msg for k in ("api_key", "permission", "401", "403", "404", "500", "503", "network")):
        return ERR_AI_ISSUE
    return ERR_AI_ISSUE


client = genai.Client(api_key=API_KEY)
live_client = genai.Client(
    api_key=API_KEY,
    http_options=types.HttpOptions(api_version="v1beta"),
)

app = FastAPI(title="Signova — SignBridge Voice Assistant Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ==============================================================================
# #DATA--PROMPT
# Manually paste or customize your SignBridge datasets, handbook, and site URL here.
# ==============================================================================
SIGNBRIDGE_SITE_URL = "https://signbridge.local"

SIGNBRIDGE_HANDBOOK = """
SIGNBRIDGE SYSTEM HANDBOOK:
- Binary finger encoding: "1" denotes an OPEN finger, "0" denotes a CLOSED finger.
- Single-Handed (5-bit): Thumb, Index, Middle, Ring, Pinky.
- Two-Handed (10-bit): Left Hand bits 1-5 (Thumb..Pinky) + Right Hand bits 6-10 (Thumb..Pinky).
- Troubleshooting: keep hands centered in good lighting, palms facing camera, hold posture ~0.5s to lock detection.
""".strip()

# #DATA--PROMPT
ONE_HANDED_DATASET = {
    "00000": "STOP",
    "00001": "WASHROOM",
    "00010": "PLEASE HELP",
    "00011": "HOLD ON",
    "00100": "LET'S EAT",
    "00101": "OVER THERE",
    "00110": "LITTLE BIT",
    "00111": "I / ME",
    "01000": "ONE",
    "01001": "WE WON!",
    "01010": "I'M ANGRY",
    "01011": "I WANT THIS",
    "01100": "TAKE MY PHOTO",
    "01101": "I DON'T KNOW",
    "01110": "WHAT?",
    "01111": "Hi",
    "10000": "Good / Okay",
    "10001": "CALL ME",
    "10010": "THANK YOU",
    "10011": "SORRY",
    "10100": "NO",
    "10101": "YES",
    "10110": "I UNDERSTAND",
    "10111": "I DON'T UNDERSTAND",
    "11000": "OVER THERE",
    "11001": "COME HERE",
    "11010": "WAIT",
    "11011": "LOOK!",
    "11100": "WE DID IT!",
    "11101": "AMAZING",
    "11110": "PLEASE",
    "11111": "HELLO",
}

# #DATA--PROMPT (Add or customize any 10-bit entries here)
TWO_HANDED_DATASET = {
    "0000000000": "I",
    "0000000001": "you",
    "0000011110": "please",
    "0000011111": "thanks",
    "0010100000": "I need food",
    "0010100001": "I need water",
    "0011001001": "I have a problem",
    "0100000001": "I need medicine",
    "0101011110": "I am lost",
    "0111000000": "I need assistance",
    "0111000001": "emergency",
    "1111111111": "We can do it together",
}


class ConversationTurn(BaseModel):
    role: str
    text: str


class VoiceTurnRequest(BaseModel):
    audio_base64: Optional[str] = None
    mime_type: str = "audio/webm"
    user_query: Optional[str] = None
    sign_history: List[str] = []
    conversation_history: List[ConversationTurn] = []


def build_signova_system_prompt(sign_history: List[str]) -> str:
    one_hand_str = " | ".join(f"{k}={v}" for k, v in ONE_HANDED_DATASET.items())
    two_hand_str = " | ".join(f"{k}={v}" for k, v in TWO_HANDED_DATASET.items())
    history_block = (
        "\n".join(f"{i + 1}. {line}" for i, line in enumerate(sign_history))
        if sign_history
        else "(No recent signs extracted from SignBridge UI yet.)"
    )
    return f"""
You are Signova, the fast voice-only AI assistant for SignBridge ({SIGNBRIDGE_SITE_URL}).
Speak naturally and concisely with no markdown symbols.

{SIGNBRIDGE_HANDBOOK}

#DATA--PROMPT
ONE_HANDED_DATASET (32 entries):
{one_hand_str}

TWO_HANDED_DATASET:
{two_hand_str}

RECENT HISTORY OF USER'S SIGNS (extracted directly from SignBridge frontend):
{history_block}
""".strip()


@app.get("/api/health")
def health():
    return {"ok": True, "service": "signova-fastapi"}


@app.post("/api/signova/voice-turn")
def voice_turn(payload: VoiceTurnRequest):
    if API_KEY == "GEMINI----KEY":
        raise HTTPException(status_code=500, detail=ERR_AI_ISSUE)

    try:
        user_query = (payload.user_query or "").strip()
        if not user_query and payload.audio_base64:
            audio_bytes = base64.b64decode(payload.audio_base64)
            transcribe = client.models.generate_content(
                model="gemini-3.5-transcribe",
                contents=[
                    types.Part.from_bytes(data=audio_bytes, mime_type=payload.mime_type),
                    "Transcribe this spoken user query accurately. Return only the spoken words.",
                ],
            )
            user_query = (transcribe.text or "").strip()

        if not user_query:
            raise HTTPException(status_code=400, detail=ERR_SYSTEM_BUG)

        prev_turns = "\n".join(
            f"{'User' if t.role == 'user' else 'Signova'}: {t.text}"
            for t in payload.conversation_history[-8:]
        )
        history_lines = "\n".join(payload.sign_history) or "None yet."

        prompt = f"""
PREVIOUS CONVERSATION:
{prev_turns or 'None.'}

HERE IS THE HISTORY OF USER'S SIGNS:
{history_lines}

HERE IS USER'S QUERY (Voice Input):
{user_query}
""".strip()

        reply = client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=build_signova_system_prompt(payload.sign_history),
                thinking_config=types.ThinkingConfig(
                    thinking_level=types.ThinkingLevel.LOW
                ),
            ),
        )
        reply_text = (reply.text or "").strip()

        tts = live_client.models.generate_content(
            model="gemini-3.8-flash-lite-tts",
            contents=reply_text,
            config=types.GenerateContentConfig(
                response_modalities=["AUDIO"],
                speech_config=types.SpeechConfig(
                    voice_config=types.VoiceConfig(
                        prebuilt_voice_config=types.PrebuiltVoiceConfig(
                            voice_name="Zephyr"
                        )
                    )
                ),
            ),
        )

        wav_bytes = tts.candidates[0].content.parts[0].inline_data.data
        return {
            "transcript": user_query,
            "replyText": reply_text,
            "audioBase64": base64.b64encode(wav_bytes).decode("utf-8"),
            "audioMimeType": "audio/wav",
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=classify_error(exc))


@app.websocket("/live")
async def live_voice(websocket: WebSocket):
    await websocket.accept()
    if API_KEY == "GEMINI----KEY":
        await websocket.send_text(json.dumps({"type": "error", "message": ERR_AI_ISSUE}))
        await websocket.close()
        return

    try:
        init_raw = await websocket.receive_text()
        init_msg = json.loads(init_raw)
        sign_history = init_msg.get("signHistory", [])

        async with live_client.aio.live.connect(
            model="gemini-4-live",
            config=types.LiveConnectConfig(
                response_modalities=[types.Modality.AUDIO],
                system_instruction=build_signova_system_prompt(sign_history),
            ),
        ) as session:
            await websocket.send_text(json.dumps({"type": "ready"}))

            async def forward_from_client():
                while True:
                    raw = await websocket.receive_text()
                    msg = json.loads(raw)
                    if msg.get("type") == "audio" and msg.get("data"):
                        await session.send_realtime_input(
                            audio=types.Blob(
                                data=base64.b64decode(msg["data"]),
                                mime_type="audio/pcm;rate=16000",
                            )
                        )
                    elif msg.get("type") == "sign_history_update":
                        await session.send_context_update(
                            system_instruction=build_signova_system_prompt(
                                msg.get("signHistory", [])
                            )
                        )

            import asyncio

            async def forward_to_client():
                async for response in session.receive():
                    sc = response.server_content
                    if sc and sc.model_turn:
                        for part in sc.model_turn.parts:
                            if part.inline_data and part.inline_data.data:
                                await websocket.send_text(
                                    json.dumps(
                                        {
                                            "type": "audio",
                                            "data": base64.b64encode(
                                                part.inline_data.data
                                            ).decode("utf-8"),
                                        }
                                    )
                                )
                    if sc and sc.turn_complete:
                        await websocket.send_text(json.dumps({"type": "turn_complete"}))

            await asyncio.gather(forward_from_client(), forward_to_client())
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        await websocket.send_text(json.dumps({"type": "error", "message": classify_error(exc)}))
