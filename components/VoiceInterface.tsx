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
  convoOn: boolean;
  onConvoChange: (on: boolean) => void;
  listenTick: number;
};

export default function VoiceControls({
  onTranscript,
  onError,
  disabled,
  voiceOn,
  onToggleVoice,
  convoOn,
  onConvoChange,
  listenTick,
}: Props) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(true);
  const recRef = useRef<RecognitionLike | null>(null);
  const cbRef = useRef(onTranscript);
  const convoRef = useRef(convoOn);
  const startRef = useRef<() => void>(() => {});
  const lastTick = useRef(listenTick);
  const [lang, setLang] = useState<"en-IN" | "hi-IN">("en-IN");
  const langRef = useRef<"en-IN" | "hi-IN">("en-IN");

  useEffect(() => {
    cbRef.current = onTranscript;
    convoRef.current = convoOn;
    langRef.current = lang;
  });

  useEffect(() => {
    setSupported(getRecognitionCtor() !== null);
    return () => {
      recRef.current?.abort();
    };
  }, []);

  function startListening() {
    if (recRef.current) return;
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;

    stopSpeaking();
    onError("");

    const rec = new Ctor();
    rec.lang = langRef.current;
    rec.interimResults = false;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onresult = (e) => {
      const text = e.results[0]?.[0]?.transcript?.trim();
      if (text) cbRef.current(text);
    };
    rec.onerror = (e) => {
      if (e.error === "aborted") return;
      if (e.error === "not-allowed") {
        onError("Mic permission blocked hai. Browser settings mein allow karo.");
      } else if (e.error === "no-speech") {
        onError("Kuch sunai nahi diya, conversation mode band.");
      } else {
        onError("Voice error: " + e.error);
      }
      onConvoChange(false);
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
      recRef.current = null;
      onError("Mic start nahi ho paya.");
      onConvoChange(false);
    }
  }

  useEffect(() => {
    startRef.current = startListening;
  });

  useEffect(() => {
    if (listenTick !== lastTick.current) {
      lastTick.current = listenTick;
      if (convoRef.current) startRef.current();
    }
  }, [listenTick]);

  function toggleMic() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    startListening();
  }

  function toggleConvo() {
    if (convoOn) {
      onConvoChange(false);
      recRef.current?.abort();
      stopSpeaking();
    } else {
      onConvoChange(true);
      startListening();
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
        className="btn icon"
        onClick={() => setLang((l) => (l === "en-IN" ? "hi-IN" : "en-IN"))}
        title="Mic language"
        aria-label="Switch mic language"
      >
        {lang === "en-IN" ? "EN" : "हि"}
      </button>
      <button
        className={convoOn ? "btn icon listening" : "btn icon"}
        onClick={toggleConvo}
        disabled={disabled || !supported}
        title="Conversation mode"
        aria-label="Toggle conversation mode"
      >
        🎧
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
