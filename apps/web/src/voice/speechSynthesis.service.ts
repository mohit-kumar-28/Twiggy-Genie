export function isSpeechSynthesisSupported(win: Window = window): boolean {
  return typeof win !== "undefined" && "speechSynthesis" in win && typeof SpeechSynthesisUtterance !== "undefined";
}

export function sanitizeSpokenText(raw: string): string {
  return raw
    .replace(/tg_[a-zA-Z0-9_-]+/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/₹\s*(\d+)/g, "$1 rupees")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 420);
}

export function pickPreferredVoice(
  voices: SpeechSynthesisVoice[],
  lang: "en-IN" | "hi-IN",
  preferredName?: string | null
): SpeechSynthesisVoice | null {
  if (preferredName) {
    const exact = voices.find((v) => v.name === preferredName);
    if (exact) return exact;
  }
  const exactLang = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase());
  if (exactLang) return exactLang;
  const prefix = lang.split("-")[0]!.toLowerCase();
  return voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ?? voices[0] ?? null;
}

export function speakAssistantReply(
  text: string,
  options: {
    lang: "en-IN" | "hi-IN";
    rate?: number;
    preferredVoiceName?: string | null;
    onStart?: () => void;
    onEnd?: () => void;
  },
  win: Window = window
): boolean {
  if (!isSpeechSynthesisSupported(win)) return false;
  const safeText = sanitizeSpokenText(text);
  if (!safeText) return false;

  win.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(safeText);
  utterance.lang = options.lang;
  utterance.rate = Math.min(1.8, Math.max(0.6, options.rate ?? 1.0));
  const voices = win.speechSynthesis.getVoices?.() ?? [];
  const voice = pickPreferredVoice(voices, options.lang, options.preferredVoiceName);
  if (voice) utterance.voice = voice;

  utterance.onstart = () => options.onStart?.();
  utterance.onend = () => options.onEnd?.();
  utterance.onerror = () => options.onEnd?.();

  win.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking(win: Window = window): void {
  if (isSpeechSynthesisSupported(win)) {
    win.speechSynthesis.cancel();
  }
}
