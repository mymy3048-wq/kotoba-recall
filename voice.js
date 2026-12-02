// Japanese Neural/Web Speech Audio Player (with optional MP3 override)
(function () {
  let preferredJaVoice = null;
  let currentAudio = null;
  let speakSeq = 0;

  function loadVoices() {
    if (!("speechSynthesis" in window)) return;
    const all = window.speechSynthesis.getVoices() || [];
    const jaAll = all.filter((v) => /^ja([-_]JP)?$/i.test(v.lang));
    preferredJaVoice =
      jaAll.find((v) => /natural|nanami|keita|google 日本語|kyoko|otoya|haruka/i.test(v.name)) ||
      jaAll[0] ||
      null;
  }

  loadVoices();
  if ("speechSynthesis" in window) {
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
  }

  function stopCurrent() {
    if (currentAudio) {
      try {
        currentAudio.onended = null;
        currentAudio.onerror = null;
        currentAudio.pause();
        currentAudio.currentTime = 0;
      } catch (e) {
        // ignore
      }
      currentAudio = null;
    }
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {
        // ignore
      }
    }
  }

  window.stopSpeaking = function () {
    speakSeq += 1;
    stopCurrent();
  };

  function speakJaFallback(text, rate, seq, onEnd) {
    if (seq !== speakSeq || !("speechSynthesis" in window) || !text) {
      if (typeof onEnd === "function") onEnd();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ja-JP";
      u.rate = typeof rate === "number" ? rate : 0.96;
      u.pitch = 1.0;
      if (preferredJaVoice) u.voice = preferredJaVoice;
      u.onend = () => {
        if (seq === speakSeq && typeof onEnd === "function") onEnd();
      };
      u.onerror = () => {
        if (seq === speakSeq && typeof onEnd === "function") onEnd();
      };
      window.speechSynthesis.speak(u);
    } catch (e) {
      if (typeof onEnd === "function") onEnd();
    }
  }

  window.speakJapanese = function (text, options) {
    const opts = options || {};
    const rate = typeof opts.rate === "number" ? opts.rate : 0.96;
    const audioUrl = opts.audioUrl || null;
    const onEnd = typeof opts.onEnd === "function" ? opts.onEnd : null;

    const seq = ++speakSeq;
    stopCurrent();

    if (audioUrl) {
      const audio = new Audio(audioUrl);
      audio.playbackRate = rate;
      currentAudio = audio;
      audio.onended = () => {
        if (seq !== speakSeq) return;
        currentAudio = null;
        if (onEnd) onEnd();
      };
      audio.onerror = () => {
        if (seq !== speakSeq) return;
        currentAudio = null;
        speakJaFallback(text, rate, seq, onEnd);
      };
      try {
        const p = audio.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => {
            if (seq !== speakSeq) return;
            currentAudio = null;
            speakJaFallback(text, rate, seq, onEnd);
          });
        }
      } catch (e) {
        currentAudio = null;
        speakJaFallback(text, rate, seq, onEnd);
      }
      return;
    }

    speakJaFallback(text, rate, seq, onEnd);
  };
})();
