// Mobile-safe Japanese Neural MP3 Player with resilient Web Speech API fallback
(function () {
  let preferredJaVoice = null;
  let sharedAudio = null;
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

  function getSharedAudio() {
    if (!sharedAudio) {
      sharedAudio = new Audio();
      sharedAudio.preload = "auto";
      sharedAudio.playsInline = true;
    }
    return sharedAudio;
  }

  function stopCurrent() {
    if (sharedAudio) {
      try {
        sharedAudio.onplaying = null;
        sharedAudio.onended = null;
        sharedAudio.onerror = null;
        sharedAudio.pause();
        sharedAudio.currentTime = 0;
      } catch (e) {
        // ignore
      }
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

  function speakJaFallback(text, rate, seq, onStart, onEnd, onError) {
    if (seq !== speakSeq || !text) {
      if (typeof onEnd === "function") onEnd();
      return;
    }
    if (!("speechSynthesis" in window)) {
      if (typeof onError === "function") onError("이 브라우저에서는 음성을 지원하지 않아요.");
      if (typeof onEnd === "function") onEnd();
      return;
    }

    const doSpeak = () => {
      if (seq !== speakSeq) return;
      try {
        loadVoices();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "ja-JP";
        u.rate = typeof rate === "number" ? rate : 0.95;
        u.pitch = 1.0;
        if (preferredJaVoice) u.voice = preferredJaVoice;

        // Prevent Chrome GC from silently dropping utterance
        window._activeJaUtterance = u;

        let finished = false;
        const done = () => {
          if (finished) return;
          finished = true;
          if (seq === speakSeq && typeof onEnd === "function") onEnd();
        };

        u.onstart = () => {
          if (seq === speakSeq && typeof onStart === "function") onStart();
        };
        u.onend = done;
        u.onerror = () => {
          if (seq === speakSeq && typeof onError === "function") {
            onError("기기에 일본어 음성이 설치되어 있지 않아 재생에 실패했어요.");
          }
          done();
        };

        window.speechSynthesis.speak(u);
      } catch (e) {
        if (typeof onError === "function") onError("음성 재생 중 오류가 발생했어요.");
        if (typeof onEnd === "function") onEnd();
      }
    };

    try {
      const wasSpeaking = window.speechSynthesis.speaking || window.speechSynthesis.pending;
      window.speechSynthesis.cancel();
      if (wasSpeaking) {
        setTimeout(doSpeak, 70);
      } else {
        doSpeak();
      }
    } catch (e) {
      doSpeak();
    }
  }

  window.speakJapanese = function (text, options) {
    const opts = options || {};
    const rate = typeof opts.rate === "number" ? opts.rate : 1.0;
    const audioUrl = opts.audioUrl || null;
    const onStart = typeof opts.onStart === "function" ? opts.onStart : null;
    const onEnd = typeof opts.onEnd === "function" ? opts.onEnd : null;
    const onError = typeof opts.onError === "function" ? opts.onError : null;

    const seq = ++speakSeq;
    stopCurrent();

    if (audioUrl) {
      const audio = getSharedAudio();
      let settled = false;

      const finish = () => {
        if (settled) return;
        settled = true;
        if (seq === speakSeq && typeof onEnd === "function") onEnd();
      };

      audio.onplaying = () => {
        if (seq === speakSeq && onStart) onStart();
      };
      audio.onended = finish;
      audio.onerror = () => {
        if (settled || seq !== speakSeq) return;
        settled = true;
        speakJaFallback(text, rate, seq, onStart, onEnd, onError);
      };

      try {
        audio.src = audioUrl;
        audio.playbackRate = 1.0;
        audio.load();
        const p = audio.play();
        if (p && typeof p.catch === "function") {
          p.catch((err) => {
            if (settled || seq !== speakSeq) return;
            settled = true;
            if (err && err.name === "NotAllowedError") {
              // Autoplay blocked by mobile browser policy — don't spam error, let user tap Listen
              if (onEnd) onEnd();
            } else {
              speakJaFallback(text, rate, seq, onStart, onEnd, onError);
            }
          });
        }
      } catch (e) {
        if (!settled && seq === speakSeq) {
          settled = true;
          speakJaFallback(text, rate, seq, onStart, onEnd, onError);
        }
      }
      return;
    }

    speakJaFallback(text, rate, seq, onStart, onEnd, onError);
  };
})();
