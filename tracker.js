/**
 * Aviation English I — Otomatik Öğrenci Takip, İlerleme Kayıt ve Yanlış Analizi Modülü
 * Part 1–4 HTML sayfaları, index.html, karne.html ve googleappscript.txt (action=saveResult) ile tam uyumludur.
 */
(function () {
  "use strict";

  const GOOGLE_SCRIPT_URL =
    "https://script.google.com/macros/s/AKfycby4ox92bkZEtvttlopOCVbmFAW3WPp3XE3HNc1JpuzLZEU6Qxf3d72NHeLtWAi_fVeO/exec";
  const SESSION_STORAGE_KEY = "ae1_student_session_v1";
  const PROGRESS_STORAGE_KEY = "ae1_module_progress_v1";

  let syncTimeout = null;
  let lastSavedSignature = "";

  function detectModuleInfo() {
    const title = document.title || "";
    const path = decodeURIComponent(window.location.pathname || "");
    const combined = `${title} ${path}`;

    if (/Part\s*1|Part_1|A[–-]G/i.test(combined)) {
      return { key: "part1", name: "Part 1 (Modül A–G)" };
    }
    if (/Part\s*2|Part_2|H[–-]M/i.test(combined)) {
      return { key: "part2", name: "Part 2 (Modül H–M)" };
    }
    if (/Part\s*3|Part_3|N[–-]S/i.test(combined)) {
      return { key: "part3", name: "Part 3 (Modül N–S)" };
    }
    if (/Part\s*4|Part_4|T[–-]Y/i.test(combined)) {
      return { key: "part4", name: "Part 4 (Modül T–Y)" };
    }
    return { key: "part1", name: "Part 1 (Modül A–G)" };
  }

  function getStudentSession() {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.studentId ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function updateSessionIndicator() {
    const session = getStudentSession();
    const statusText = document.getElementById("session-status-text");
    if (!statusText) return;

    if (session) {
      statusText.textContent = `${session.studentName} (${session.studentId}) · Otomatik Kayıt Aktif`;
    } else {
      statusText.textContent = "Misafir Modu · Kayıt İçin Portala Giriş Yapın";
    }
  }

  function collectCurrentMetrics() {
    const state = typeof appState !== "undefined" ? appState : {};
    const cardsArr = typeof FLASHCARDS !== "undefined" ? FLASHCARDS : [];
    const quizArr = typeof QUIZ_QUESTIONS !== "undefined" ? QUIZ_QUESTIONS : [];
    const tfArr = typeof TF_CARDS !== "undefined" ? TF_CARDS : [];

    const masteredCount = Array.isArray(state.masteredIds) ? state.masteredIds.length : 0;
    const totalCards = cardsArr.length || 7;
    const cardsStat = `${masteredCount}/${totalCards}`;

    const quizAnswers = state.quizAnswers || {};
    const totalQuiz = quizArr.length || 10;
    let quizAnsweredCount = 0;
    let quizCorrectCount = 0;
    const wrongDetails = [];
    const wrongRefs = [];

    quizArr.forEach(function (q, idx) {
      const chosen = quizAnswers[q.id];
      if (typeof chosen === "number") {
        quizAnsweredCount += 1;
        if (chosen === q.correct) {
          quizCorrectCount += 1;
        } else {
          const refLabel = `S${idx + 1} (${q.module || q.id})`;
          wrongRefs.push(refLabel);
          wrongDetails.push({
            questionRef: refLabel,
            questionText: q.question || "-",
            studentChoice: Array.isArray(q.options) ? q.options[chosen] || "-" : String(chosen),
            correctChoice: Array.isArray(q.options) ? q.options[q.correct] || "-" : String(q.correct)
          });
        }
      }
    });

    const tfAnswers = state.tfAnswers || {};
    const totalTf = tfArr.length || 3;
    let tfCorrectCount = 0;

    tfArr.forEach(function (card, idx) {
      const chosen = tfAnswers[card.id];
      if (typeof chosen === "boolean") {
        if (chosen === card.correctAnswer) {
          tfCorrectCount += 1;
        } else {
          const refLabel = `D/Y ${idx + 1} (${card.module || card.id})`;
          wrongRefs.push(refLabel);
          wrongDetails.push({
            questionRef: refLabel,
            questionText: card.trText || card.enText || "-",
            studentChoice: chosen ? "DOĞRU" : "YANLIŞ",
            correctChoice: card.correctAnswer ? "DOĞRU" : "YANLIŞ"
          });
        }
      }
    });

    const successPct = totalQuiz > 0 ? Math.round((quizCorrectCount / totalQuiz) * 100) : 0;
    const passStatus =
      quizAnsweredCount < totalQuiz
        ? "Devam Ediyor"
        : quizCorrectCount >= 8
          ? "Baraj Geçildi"
          : "Baraj Altı";

    return {
      cardsStat: cardsStat,
      quizScore: `${quizCorrectCount}/${totalQuiz}`,
      successRate: `%${successPct}`,
      quizAnswered: `${quizAnsweredCount}/${totalQuiz}`,
      tfScore: `${tfCorrectCount}/${totalTf}`,
      wrongSummary: wrongRefs.length > 0 ? wrongRefs.join(", ") : "Yok",
      passStatus: passStatus,
      wrongDetails: wrongDetails,
      hasAnyActivity: masteredCount > 0 || quizAnsweredCount > 0 || Object.keys(tfAnswers).length > 0
    };
  }

  function saveLocalProgress(session, modInfo, metrics) {
    try {
      const allProg = JSON.parse(localStorage.getItem(PROGRESS_STORAGE_KEY) || "{}");
      if (!allProg[session.studentId]) {
        allProg[session.studentId] = {};
      }
      allProg[session.studentId][modInfo.key] = {
        quizScore: metrics.quizScore,
        cardsStat: metrics.cardsStat,
        tfScore: metrics.tfScore,
        passStatus: metrics.passStatus,
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(allProg));
    } catch (e) {}
  }

  async function syncProgressToServer() {
    const session = getStudentSession();
    if (!session) return;

    const modInfo = detectModuleInfo();
    const metrics = collectCurrentMetrics();
    if (!metrics.hasAnyActivity) return;

    saveLocalProgress(session, modInfo, metrics);

    const signature = JSON.stringify({
      id: session.studentId,
      mod: modInfo.name,
      cards: metrics.cardsStat,
      quiz: metrics.quizScore,
      ans: metrics.quizAnswered,
      tf: metrics.tfScore,
      wrong: metrics.wrongSummary
    });

    if (signature === lastSavedSignature) return;
    lastSavedSignature = signature;

    const statusText = document.getElementById("session-status-text");
    if (statusText) {
      statusText.textContent = `${session.studentName} (${session.studentId}) · Kaydediliyor...`;
    }

    try {
      await fetch(GOOGLE_SCRIPT_URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "saveResult",
          studentId: session.studentId,
          studentName: session.studentName,
          moduleName: modInfo.name,
          cardsStat: metrics.cardsStat,
          quizScore: metrics.quizScore,
          successRate: metrics.successRate,
          quizAnswered: metrics.quizAnswered,
          tfScore: metrics.tfScore,
          wrongSummary: metrics.wrongSummary,
          passStatus: metrics.passStatus,
          wrongDetails: metrics.wrongDetails
        })
      });

      if (statusText) {
        statusText.textContent = `${session.studentName} (${session.studentId}) · Sonuçlar Kaydedildi ✓`;
      }
    } catch (err) {
      lastSavedSignature = "";
      if (statusText) {
        statusText.textContent = `${session.studentName} (${session.studentId}) · Yerel Kayıt Aktif`;
      }
    }
  }

  function scheduleSync() {
    clearTimeout(syncTimeout);
    syncTimeout = setTimeout(syncProgressToServer, 800);
  }

  function hookSavePersistedState() {
    if (typeof window.savePersistedState === "function" && !window.savePersistedState.__ae1Hooked) {
      const originalSave = window.savePersistedState;
      window.savePersistedState = async function () {
        const res = await originalSave.apply(this, arguments);
        scheduleSync();
        return res;
      };
      window.savePersistedState.__ae1Hooked = true;
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    updateSessionIndicator();
    hookSavePersistedState();
  });

  window.addEventListener("storage", function (e) {
    if (e.key === SESSION_STORAGE_KEY) {
      updateSessionIndicator();
    }
  });
})();
