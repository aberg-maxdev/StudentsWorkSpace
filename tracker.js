/**
 * Aviation English I — Ortak Oturum Doğrulama, Sınav Gönderimi ve İstatistik İzleyici (tracker.js)
 */

const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyTV2s9SPTluC92RB8WRCOyPFF04QvqUifZoCiEH0k5J_Y-Ll0_ibebJCH-KBxNQ2j-/exec";
const SESSION_STORAGE_KEY = "ae1_student_session_v1";
const PROGRESS_STORAGE_KEY = "ae1_module_progress_v1";

(function () {
  function getActiveSession() {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.studentId ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  const session = getActiveSession();
  if (!session) {
    window.location.replace("index.html");
    return;
  }

  function detectModuleKey() {
    const path = decodeURIComponent(window.location.pathname || "");
    if (path.includes("Part_1")) return { id: "part1", label: "Part 1 (Modül A–G)" };
    if (path.includes("Part_2")) return { id: "part2", label: "Part 2 (Modül H–M)" };
    if (path.includes("Part_3")) return { id: "part3", label: "Part 3 (Modül N–S)" };
    if (path.includes("Part_4")) return { id: "part4", label: "Part 4 (Modül T–Y)" };
    return { id: "unknown", label: document.title || "Modül" };
  }

  const currentMod = detectModuleKey();
  let lastSyncedSignature = "";
  const reportedWrongKeys = new Set();

  function enhanceHeaderUI() {
    const topbarLeft = document.querySelector(".topbar-left");
    if (topbarLeft && !document.getElementById("btn-back-portal")) {
      const portalLink = document.createElement("a");
      portalLink.id = "btn-back-portal";
      portalLink.className = "btn-portal";
      portalLink.href = "index.html";
      portalLink.innerHTML = '<i class="ti ti-home" aria-hidden="true"></i><span>Portal</span>';
      topbarLeft.insertBefore(portalLink, topbarLeft.firstChild);
    }

    const statusEl = document.getElementById("session-status-text");
    if (statusEl) {
      statusEl.textContent = `${session.studentName} (${session.studentId})`;
    }

    const indicator = document.getElementById("session-indicator");
    if (indicator && !document.getElementById("btn-student-logout")) {
      const logoutBtn = document.createElement("button");
      logoutBtn.id = "btn-student-logout";
      logoutBtn.type = "button";
      logoutBtn.className = "hb-btn hb-btn--secondary text-xs";
      logoutBtn.style.minHeight = "34px";
      logoutBtn.style.padding = "0 10px";
      logoutBtn.innerHTML = '<i class="ti ti-logout" aria-hidden="true"></i><span>Çıkış</span>';
      logoutBtn.onclick = function () {
        localStorage.removeItem(SESSION_STORAGE_KEY);
        window.location.href = "index.html";
      };
      indicator.parentNode.appendChild(logoutBtn);
    }
  }

  function injectSubmitQuizUI() {
    const quizPanel = document.getElementById("panel-quiz");
    if (!quizPanel || document.getElementById("btn-submit-quiz-top")) return;

    // 1. Üst Sınav Durum Çubuğuna "Sınavı Bitir ve Kaydet" Düğmesi Ekle
    const resetBtn = document.getElementById("quiz-reset-btn");
    if (resetBtn && resetBtn.parentNode) {
      const submitTopBtn = document.createElement("button");
      submitTopBtn.id = "btn-submit-quiz-top";
      submitTopBtn.type = "button";
      submitTopBtn.className = "hb-btn hb-btn--primary";
      submitTopBtn.innerHTML = '<i class="ti ti-send" aria-hidden="true"></i><span>Sınavı Bitir ve Kaydet</span>';
      submitTopBtn.onclick = function () {
        submitQuizManually(submitTopBtn);
      };
      resetBtn.parentNode.insertBefore(submitTopBtn, resetBtn);
    }

    // 2. Sınav Sorularının En Altına da Büyük "Sınavı Bitir ve Kaydet" Kartı Ekle
    const bottomBox = document.createElement("div");
    bottomBox.className = "doc-card flex flex-col sm:flex-row sm:items-center justify-between gap-4";
    bottomBox.style.borderLeft = "6px solid var(--positive)";
    bottomBox.innerHTML = `
      <div>
        <div class="font-bold text-base">Değerlendirme Sınavını Tamamla</div>
        <p class="m-0 text-sm" id="quiz-submit-status-msg" style="color: var(--on-surface-variant);">
          Yanıtlarınızı tamamladıktan sonra sonuçlarınızı ve yanlış analizini sisteme kaydetmek için gönderin.
        </p>
      </div>
      <button type="button" id="btn-submit-quiz-bottom" class="hb-btn hb-btn--primary shrink-0">
        <i class="ti ti-circle-check" aria-hidden="true"></i>
        <span>Sınavı Bitir ve Kaydet</span>
      </button>
    `;
    quizPanel.appendChild(bottomBox);

    const bottomBtn = document.getElementById("btn-submit-quiz-bottom");
    if (bottomBtn) {
      bottomBtn.onclick = function () {
        submitQuizManually(bottomBtn);
      };
    }
  }

  async function submitQuizManually(triggerBtn) {
    const metrics = readLiveMetrics();
    const statusMsg = document.getElementById("quiz-submit-status-msg");
    const topBtn = document.getElementById("btn-submit-quiz-top");
    const bottomBtn = document.getElementById("btn-submit-quiz-bottom");

    // Tüm sorular yanıtlanmadıysa uyar ama yine de göndermeye izin ver
    const [ansNum, totNum] = metrics.quizAnswered.split("/").map(Number);
    if (ansNum < totNum) {
      const proceed = window.confirm(
        `Henüz ${totNum} sorudan ${ansNum} tanesini yanıtladınız. Yine de mevcut sonuçlarınızı kaydetmek istiyor musunuz?`
      );
      if (!proceed) return;
    }

    [topBtn, bottomBtn].forEach(function (b) {
      if (b) {
        b.disabled = true;
        b.innerHTML = '<i class="ti ti-loader animate-spin" aria-hidden="true"></i><span>Kaydediliyor...</span>';
      }
    });

    // Sonuçları forced (zorunlu) olarak gönder; mevcut yanlışları da eksiksiz ekle
    const fullAnalysis = analyzeDetailedAnswers(true);
    metrics.wrongSummary = fullAnalysis.wrongSummary;
    metrics.wrongDetails = fullAnalysis.newWrongDetails;

    saveLocalSummary(metrics);
    await syncToGoogleSheets(metrics, true);

    const nowStr = new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    if (statusMsg) {
      statusMsg.style.color = "var(--positive-text)";
      statusMsg.style.fontWeight = "700";
      statusMsg.textContent = `✓ Sonuçlarınız (${metrics.quizScore} · ${metrics.successRate}) saat ${nowStr} itibarıyla başarıyla kaydedildi.`;
    }

    [topBtn, bottomBtn].forEach(function (b) {
      if (b) {
        b.disabled = false;
        b.innerHTML = '<i class="ti ti-check" aria-hidden="true"></i><span>Kaydedildi (Tekrar Gönder)</span>';
      }
    });
  }

  function analyzeDetailedAnswers(includeAllForSubmit) {
    const wrongSummaryList = [];
    const newWrongDetails = [];

    if (typeof appState !== "undefined" && appState.quizAnswers && typeof QUIZ_QUESTIONS !== "undefined") {
      QUIZ_QUESTIONS.forEach(function (q, idx) {
        const chosen = appState.quizAnswers[q.id];
        if (typeof chosen === "number" && chosen !== q.correct) {
          const refLabel = `Soru ${idx + 1} (${q.module})`;
          wrongSummaryList.push(refLabel);

          const uniqueKey = `${currentMod.id}_quiz_${q.id}`;
          if (includeAllForSubmit || !reportedWrongKeys.has(uniqueKey)) {
            reportedWrongKeys.add(uniqueKey);
            newWrongDetails.push({
              questionRef: refLabel,
              questionText: q.question,
              studentChoice: q.options[chosen] || String(chosen),
              correctChoice: q.options[q.correct] || String(q.correct)
            });
          }
        }
      });
    }

    if (typeof appState !== "undefined" && appState.tfAnswers && typeof TF_CARDS !== "undefined") {
      TF_CARDS.forEach(function (card, idx) {
        const chosen = appState.tfAnswers[card.id];
        if (typeof chosen === "boolean" && chosen !== card.correctAnswer) {
          const refLabel = `D/Y ${idx + 1} (${card.module})`;
          wrongSummaryList.push(refLabel);

          const uniqueKey = `${currentMod.id}_tf_${card.id}`;
          if (includeAllForSubmit || !reportedWrongKeys.has(uniqueKey)) {
            reportedWrongKeys.add(uniqueKey);
            newWrongDetails.push({
              questionRef: refLabel,
              questionText: card.trText || card.enText,
              studentChoice: chosen ? "DOĞRU" : "YANLIŞ",
              correctChoice: card.correctAnswer ? "DOĞRU" : "YANLIŞ"
            });
          }
        }
      });
    }

    return {
      wrongSummary: wrongSummaryList.length > 0 ? wrongSummaryList.join(", ") : "Yok",
      newWrongDetails
    };
  }

  function readLiveMetrics() {
    const flashText = (document.getElementById("hdr-flash-stat")?.textContent || "0 / 7").trim();
    const quizAnsweredText = (document.getElementById("hdr-quiz-stat")?.textContent || "0 / 10").trim();
    const quizScoreText = (document.getElementById("quiz-score-main")?.textContent || "0 / 10").trim();
    const tfText = (document.getElementById("hdr-tf-stat")?.textContent || "0 / 3").trim();

    const cardsMatch = flashText.match(/(\d+\s*\/\s*\d+)/);
    const ansMatch = quizAnsweredText.match(/(\d+)\s*\/\s*(\d+)/);
    const scoreMatch = quizScoreText.match(/(\d+)\s*\/\s*(\d+)/);
    const tfMatch = tfText.match(/(\d+\s*\/\s*\d+)/);

    const cardsStat = cardsMatch ? cardsMatch[1].replace(/\s+/g, "") : "0/7";
    const answeredNum = ansMatch ? parseInt(ansMatch[1], 10) : 0;
    const totalQ = ansMatch ? parseInt(ansMatch[2], 10) : 10;
    const scoreNum = scoreMatch ? parseInt(scoreMatch[1], 10) : 0;
    const tfStat = tfMatch ? tfMatch[1].replace(/\s+/g, "") : "0/3";

    const successPct = totalQ > 0 ? Math.round((scoreNum / totalQ) * 100) : 0;
    const passStatus = answeredNum < totalQ
      ? `Devam Ediyor (${answeredNum}/${totalQ})`
      : (scoreNum >= 8 ? "Başarılı (Baraj Geçildi)" : "Tamamlandı (Baraj Altı)");

    const analysis = analyzeDetailedAnswers(false);

    return {
      cardsStat,
      quizScore: `${scoreNum}/${totalQ}`,
      successRate: `%${successPct}`,
      quizAnswered: `${answeredNum}/${totalQ}`,
      tfScore: tfStat,
      wrongSummary: analysis.wrongSummary,
      wrongDetails: analysis.newWrongDetails,
      passStatus,
      isComplete: answeredNum === totalQ
    };
  }

  function saveLocalSummary(metrics) {
    try {
      const all = JSON.parse(localStorage.getItem(PROGRESS_STORAGE_KEY) || "{}");
      if (!all[session.studentId]) all[session.studentId] = {};
      all[session.studentId][currentMod.id] = {
        cardsStat: metrics.cardsStat,
        quizScore: metrics.quizScore,
        successRate: metrics.successRate,
        quizAnswered: metrics.quizAnswered,
        tfScore: metrics.tfScore,
        wrongSummary: metrics.wrongSummary,
        passStatus: metrics.passStatus,
        updatedAt: new Date().toLocaleString("tr-TR")
      };
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(all));
    } catch (e) {}
  }

  async function syncToGoogleSheets(metrics, force) {
    if (!GOOGLE_SCRIPT_URL || GOOGLE_SCRIPT_URL.includes("BURAYA_")) return;
    const signature = `${metrics.cardsStat}|${metrics.quizScore}|${metrics.quizAnswered}|${metrics.tfScore}|${metrics.wrongSummary}`;
    if (!force && signature === lastSyncedSignature && metrics.wrongDetails.length === 0) return;
    lastSyncedSignature = signature;

    try {
      await fetch(GOOGLE_SCRIPT_URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "saveResult",
          studentId: session.studentId,
          studentName: session.studentName,
          moduleName: currentMod.label,
          cardsStat: metrics.cardsStat,
          quizScore: metrics.quizScore,
          successRate: metrics.successRate,
          quizAnswered: metrics.quizAnswered,
          tfScore: metrics.tfScore,
          wrongSummary: metrics.wrongSummary,
          wrongDetails: metrics.wrongDetails,
          passStatus: metrics.passStatus
        })
      });
    } catch (err) {}
  }

  function handleInteractionCheck() {
    setTimeout(function () {
      const metrics = readLiveMetrics();
      saveLocalSummary(metrics);
      if (metrics.isComplete || metrics.tfScore === "3/3" || metrics.cardsStat === "7/7") {
        syncToGoogleSheets(metrics, false);
      }
    }, 150);
  }

  document.addEventListener("DOMContentLoaded", function () {
    enhanceHeaderUI();
    injectSubmitQuizUI();
    const initialMetrics = readLiveMetrics();
    saveLocalSummary(initialMetrics);
  });

  document.addEventListener("click", function (e) {
    if (e.target && e.target.closest("button")) {
      handleInteractionCheck();
    }
  });
})();