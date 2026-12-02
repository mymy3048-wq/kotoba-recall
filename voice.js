// Mobile-safe Japanese Neural MP3 Player + Duolingo-style Speech Recognition & Grading
(function () {
  let preferredJaVoice = null;
  let sharedAudio = null;
  let speakSeq = 0;
  let activeRecognition = null;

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

  // Unlock audio on first user gesture (crucial for iOS Safari / Android Chrome autoplay after speech recognition)
  window.unlockAudio = function () {
    try {
      const a = getSharedAudio();
      if (a.dataset && a.dataset.unlocked === "1") return;
      a.muted = true;
      a.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
      const p = a.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          a.pause();
          a.muted = false;
          a.currentTime = 0;
          if (a.dataset) a.dataset.unlocked = "1";
        }).catch(() => {
          a.muted = false;
        });
      } else {
        a.muted = false;
      }
    } catch (e) {
      // ignore
    }
  };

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
        audio.muted = false;
        audio.src = audioUrl;
        audio.playbackRate = 1.0;
        audio.load();
        const p = audio.play();
        if (p && typeof p.catch === "function") {
          p.catch((err) => {
            if (settled || seq !== speakSeq) return;
            settled = true;
            if (err && err.name === "NotAllowedError") {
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

  // ==================== Speech Recognition (STT) ====================
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  window.isSpeechRecognitionSupported = function () {
    return Boolean(SpeechRec);
  };

  window.stopListening = function () {
    if (activeRecognition) {
      try {
        activeRecognition.onresult = null;
        activeRecognition.onerror = null;
        activeRecognition.onend = null;
        activeRecognition.abort();
      } catch (e) {
        // ignore
      }
      activeRecognition = null;
    }
  };

  window.startJapaneseListening = function (callbacks) {
    const cb = callbacks || {};
    if (!SpeechRec) {
      if (cb.onError) cb.onError("이 브라우저에서는 음성 인식을 지원하지 않아요. Chrome 또는 Safari로 열어주세요.");
      return null;
    }

    window.stopSpeaking();
    window.stopListening();
    window.unlockAudio();

    const rec = new SpeechRec();
    rec.lang = "ja-JP";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 3;

    let finalAlternatives = [];
    let latestInterim = "";
    let finished = false;

    const finishOnce = () => {
      if (finished) return;
      finished = true;
      if (activeRecognition === rec) activeRecognition = null;
      if (finalAlternatives.length > 0) {
        if (cb.onResult) cb.onResult(finalAlternatives);
      } else if (latestInterim.trim()) {
        if (cb.onResult) cb.onResult([latestInterim.trim()]);
      } else {
        if (cb.onEmpty) cb.onEmpty();
      }
    };

    rec.onstart = () => {
      if (cb.onStart) cb.onStart();
    };

    rec.onresult = (event) => {
      let interim = "";
      const finals = [];
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          for (let j = 0; j < res.length; j++) {
            const t = (res[j].transcript || "").trim();
            if (t) finals.push(t);
          }
        } else {
          interim += res[0].transcript || "";
        }
      }
      if (interim.trim()) {
        latestInterim = interim.trim();
        if (cb.onInterim) cb.onInterim(latestInterim);
      }
      if (finals.length > 0) {
        finalAlternatives = finals;
        if (cb.onInterim) cb.onInterim(finals[0]);
      }
    };

    rec.onerror = (event) => {
      if (finished) return;
      const err = event && event.error;
      if (err === "aborted") {
        finished = true;
        if (activeRecognition === rec) activeRecognition = null;
        return;
      }
      finished = true;
      if (activeRecognition === rec) activeRecognition = null;
      let msg = "음성 인식에 실패했어요. 다시 한 번 말씀해 주세요.";
      if (err === "not-allowed" || err === "service-not-allowed") {
        msg = "마이크 권한이 거부되었어요. 브라우저 설정에서 마이크를 허용해 주세요.";
      } else if (err === "no-speech") {
        msg = "목소리가 들리지 않았어요. 마이크에 가까이 대고 다시 말씀해 주세요.";
      } else if (err === "network") {
        msg = "네트워크 연결을 확인해 주세요.";
      }
      if (cb.onError) cb.onError(msg);
    };

    rec.onend = () => {
      finishOnce();
    };

    activeRecognition = rec;
    try {
      rec.start();
    } catch (e) {
      activeRecognition = null;
      if (cb.onError) cb.onError("마이크를 시작할 수 없어요. 잠시 후 다시 시도해 주세요.");
      return null;
    }

    return {
      stop: () => {
        try {
          rec.stop();
        } catch (e) {
          finishOnce();
        }
      }
    };
  };

  // ==================== Japanese Speech Grader ====================
  function kataToHira(str) {
    return str.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  }

  function normalizeJapanese(raw) {
    let s = String(raw || "").trim();
    // Full-width digits/ascii to half-width
    s = s.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
    s = s.toLowerCase();
    // Normalize common spoken number variations
    s = s
      .replace(/ひとつ|一つ|1つ/g, "1つ")
      .replace(/ふたつ|二つ|2つ/g, "2つ")
      .replace(/いちど|一度|1度/g, "1度")
      .replace(/いちばん|一番|1番/g, "1番")
      .replace(/じゅっぷん|10分|十分/g, "10分")
      .replace(/にじ|2時|二時/g, "2時");
    // Convert katakana to hiragana so ネギ / ねぎ match
    s = kataToHira(s);
    // Strip punctuation, spaces, and conversational filler dots
    s = s.replace(/[\s\u3000、。，．・！？!?,.「」『』（）()〜～\-_]/g, "");
    return s;
  }

  function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    const dp = new Array(n + 1);
    for (let j = 0; j <= n; j++) dp[j] = j;
    for (let i = 1; i <= m; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= n; j++) {
        const temp = dp[j];
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
        prev = temp;
      }
    }
    return dp[n];
  }

  function similarity(a, b) {
    if (!a || !b) return 0;
    const maxLen = Math.max(a.length, b.length);
    if (maxLen === 0) return 1;
    const dist = levenshtein(a, b);
    return Math.max(0, 1 - dist / maxLen);
  }

  window.gradeJapaneseSpeech = function (alternatives, sentence) {
    const alts = Array.isArray(alternatives) ? alternatives : [String(alternatives || "")];
    const targetJaNorm = normalizeJapanese(sentence.ja);
    const targetKanaNorm = sentence.kana ? normalizeJapanese(sentence.kana) : "";

    let bestScore = 0;
    let bestHeard = alts[0] || "";
    let bestHeardNorm = normalizeJapanese(bestHeard);

    alts.forEach((heard) => {
      const hNorm = normalizeJapanese(heard);
      const simJa = similarity(hNorm, targetJaNorm);
      const simKana = targetKanaNorm ? similarity(hNorm, targetKanaNorm) : 0;
      const bestForAlt = Math.max(simJa, simKana);
      if (bestForAlt > bestScore) {
        bestScore = bestForAlt;
        bestHeard = heard;
        bestHeardNorm = hNorm;
      }
    });

    // Chunk-level match feedback (fuzzy substring check)
    const chunkResults = (sentence.chunks || []).map((c) => {
      const cNorm = normalizeJapanese(c.jp);
      let matched = false;
      if (cNorm && bestHeardNorm.includes(cNorm)) {
        matched = true;
      } else if (cNorm.length >= 2 && bestHeardNorm.length >= 2) {
        // Sliding window best similarity for this chunk
        let bestChunkSim = 0;
        const win = cNorm.length;
        for (let i = 0; i <= Math.max(0, bestHeardNorm.length - Math.max(1, win - 1)); i++) {
          const sub = bestHeardNorm.slice(i, i + win + 1);
          const sim = similarity(sub, cNorm);
          if (sim > bestChunkSim) bestChunkSim = sim;
        }
        matched = bestChunkSim >= 0.72;
      }
      return { jp: c.jp, matched };
    });

    // If all chunks matched, boost score slightly (prevents minor kanji/particle STT quirks from under-scoring)
    const matchedChunks = chunkResults.filter((x) => x.matched).length;
    if (chunkResults.length > 0 && matchedChunks === chunkResults.length && bestScore < 0.92) {
      bestScore = Math.max(bestScore, 0.92);
    }

    const score = Math.round(bestScore * 100);
    if (score >= 95) {
      chunkResults.forEach((c) => {
        c.matched = true;
      });
    }
    let tier = "retry"; // retry | close | perfect
    let recommendedRating = "again";
    let headline = "조금 더 연습해 봐요!";
    let subtext = "원어민 발음을 잘 듣고 다시 한 번 따라 말해 보세요.";

    if (score >= 85) {
      tier = "perfect";
      recommendedRating = "good";
      headline = "완벽해요! 자연스럽게 잘 말씀하셨어요";
      subtext = "원어민 발음으로 한 번 더 확인하며 귀에 익혀보세요.";
    } else if (score >= 60) {
      tier = "close";
      recommendedRating = "hard";
      headline = "거의 맞았어요! 조금만 다듬으면 완벽해요";
      subtext = "놓친 부분을 원어민 발음과 비교해 보세요.";
    }

    return {
      score,
      tier,
      recommendedRating,
      headline,
      subtext,
      heard: bestHeard,
      chunkResults
    };
  };
})();
