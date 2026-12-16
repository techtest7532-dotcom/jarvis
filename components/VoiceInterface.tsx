"use client";

import { useEffect, useRef, useState } from "react";
import {
  getRecognitionCtor,
  stopSpeaking,
  type RecognitionLike,
} from "@/lib/voice/speech";

type Props = {
  onTranscript: (text: string) => void;
  onError: (message: string) => void;
  disabled?: boolean;
  voiceOn: boolean;
  onToggleVoice: () => void;
};

export default function VoiceControls({
  onTranscript,
  onError,
  disabled,
  voiceOn,
  onToggleVoice,
}: Props) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(true);
  const recRef = useRef<RecognitionLike | null>(null);
  const cbRef = useRef(onTranscript);

  useEffect(() => {
    cbRef.current = onTranscript;
  });

  useEffect(() => {
    setSupported(getRecognitionCtor() !== null);
    return () => {
      recRef.current?.abort();
    };
  }, []);

  function toggleMic() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;

    stopSpeaking();
    onError("");

    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onresult = (e) => {
      const text = e.results[0]?.[0]?.transcript?.trim();
      if (text) cbRef.current(text);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed") {
        onError("Mic permission blocked hai. Browser settings mein allow karo.");
      } else if (e.error === "no-speech") {
        onError("Kuch sunai nahi diya. Dobara try karo.");
      } else if (e.error !== "aborted") {
        onError("Voice error: " + e.error);
      }
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
    };

    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      onError("Mic start nahi ho paya.");
    }
  }

  function toggleSpeaker() {
    if (voiceOn) stopSpeaking();
    onToggleVoice();
  }

  return (
    <>
      <button
        className="btn icon"
        onClick={toggleSpeaker}
        title={voiceOn ? "Voice reply on" : "Voice reply off"}
        aria-label="Toggle voice reply"
      >
        {voiceOn ? "🔊" : "🔇"}
      </button>
      <button
        className={listening ? "btn icon listening" : "btn icon"}
        onClick={toggleMic}
        disabled={disabled || !supported}
        title={supported ? "Speak" : "Is browser mein mic support nahi hai"}
        aria-label="Speak to JARVIS"
      >
        {listening ? "⏹" : "🎤"}
      </button>
    </>
  );
}
