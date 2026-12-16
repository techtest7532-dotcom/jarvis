export interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult:
    | ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionCtor = new () => RecognitionLike;

export function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

let speakToken = 0;

export function stopSpeaking() {
  speakToken++;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
}

export function speak(text: string, onDone?: () => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onDone?.();
    return;
  }
  window.speechSynthesis.cancel();
  const mine = ++speakToken;
  const clean = text.replace(/[*_`#>]/g, "").slice(0, 1500);
  if (!clean.trim()) {
    onDone?.();
    return;
  }
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.lang = /[\u0900-\u097F]/.test(clean) ? "hi-IN" : "en-IN";
  utterance.rate = 1;
  utterance.pitch = 0.95;
  utterance.onend = () => {
    if (mine === speakToken) onDone?.();
  };
  utterance.onerror = () => {
    if (mine === speakToken) onDone?.();
  };
  window.speechSynthesis.speak(utterance);
}
