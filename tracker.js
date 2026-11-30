/**
 * Aviation English I — Ortak Oturum Doğrulama, Sınav Gönderimi ve İstatistik İzleyici (tracker.js)
 * GET isteği ile Google Apps Script'ten gerçek kayıt onayı alır.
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
    if (!quizPanel) return;

    if (!document.getElementById("btn-submit-quiz-top")) {
      const resetBtn = document.getElementById("quiz-reset-btn");
      if (resetBtn && resetBtn.parentNode) {
        const submitTopBtn = document.createElement("button");
        submitTopBtn.id = "btn-submit-quiz-top";
        submitTopBtn.type = "button";
        submitTopBtn.className = "hb-btn hb-btn--primary";
        submitTopBtn.innerHTML = '<i class="ti ti-send" aria-hidden="true"></i><span>Sınavı Bitir ve Kaydet</span>';
        submitTopBtn.onclick = function () {
          submitQuizManually();
        };
        resetBtn.parentNode.insertBefore(submitTopBtn, resetBtn);
      }
    }

    if (!document.getElementById("btn-submit-quiz-bottom")) {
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
          submitQuizManually();
        };
      }
    }
  }

  function analyzeDOMWrongAnswers(includeAllForSubmit) {
    const wrongSummaryList = [];
    const newWrongDetails = [];

    const quizArticles = document.querySelectorAll("#quiz-container > article");
    quizArticles.forEach(function (art, idx) {
      const wrongOpt = art.querySelector(".quiz-option.is-wrong");
      const correctOpt = art.querySelector(".quiz-option.is-correct");
      if (wrongOpt) {
        const modBadge = art.querySelector(".amber-badge")?.textContent?.trim() || `Soru ${idx + 1}`;
        const qTitle = art.querySelector("h3.card-title")?.textContent?.trim() || `Soru ${idx + 1}`;
        const refLabel = `Soru ${idx + 1} (${modBadge})`;
        wrongSummaryList.push(refLabel);

        const uniqueKey = `${currentMod.id}_quiz_${idx + 1}`;
        if (includeAllForSubmit || !reportedWrongKeys.has(uniqueKey)) {
          reportedWrongKeys.add(uniqueKey);
          newWrongDetails.push({
            questionRef: refLabel,
            questionText: qTitle.slice(0, 140),
            studentChoice: wrongOpt.textContent.trim().slice(0, 100),
            correctChoice: correctOpt ? correctOpt.textContent.trim().slice(0, 100) : "-"
          });
        }
      }
    });

    const tfArticles = document.querySelectorAll("#tf-container > article");
    tfArticles.forEach(function (art, idx) {
      const wrongOpt = art.querySelector(".quiz-option.is-wrong");
      const correctOpt = art.querySelector(".quiz-option.is-correct");
      if (wrongOpt) {
        const modBadge = art.querySelector(".amber-badge")?.textContent?.trim() || `D/Y ${idx + 1}`;
        const pTags = art.querySelectorAll("p");
        const qText = pTags.length > 1 ? pTags[1].textContent.trim() : (pTags[0]?.textContent?.trim() || `D/Y ${idx + 1}`);
        const refLabel = `D/Y ${idx + 1} (${modBadge})`;
        wrongSummaryList.push(refLabel);

        const uniqueKey = `${currentMod.id}_tf_${idx + 1}`;
        if (includeAllForSubmit || !reportedWrongKeys.has(uniqueKey)) {
          reportedWrongKeys.add(uniqueKey);
          newWrongDetails.push({
            questionRef: refLabel,
            questionText: qText.slice(0, 140),
            studentChoice: wrongOpt.textContent.trim(),
            correctChoice: correctOpt ? correctOpt.textContent.trim() : "-"
          });
        }
      }
    });

    return {
      wrongSummary: wrongSummaryList.length > 0 ? wrongSummaryList.join(", ") : "Yok",
      newWrongDetails
    };
  }

  function readLiveMetrics(includeAllWrong) {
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

    const analysis = analyzeDOMWrongAnswers(Boolean(includeAllWrong));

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
    if (!GOOGLE_SCRIPT_URL || GOOGLE_SCRIPT_URL.includes("BURAYA_")) {
      return { status: "error", message: "Google Script URL tanımlı değil." };
    }

    const signature = `${metrics.cardsStat}|${metrics.quizScore}|${metrics.quizAnswered}|${metrics.tfScore}|${metrics.wrongSummary}`;
    if (!force && signature === lastSyncedSignature && metrics.wrongDetails.length === 0) {
      return { status: "skipped" };
    }
    lastSyncedSignature = signature;

    const queryParams = new URLSearchParams({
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
      passStatus: metrics.passStatus,
      wrongDetailsJson: JSON.stringify(metrics.wrongDetails || [])
    });

    try {
      const response = await fetch(`${GOOGLE_SCRIPT_URL}?${queryParams.toString()}`);
      const data = await response.json();
      return data;
    } catch (err) {
      return { status: "error", message: err.message };
    }
  }

  async function submitQuizManually() {
    const metrics = readLiveMetrics(true);
    const statusMsg = document.getElementById("quiz-submit-status-msg");
    const topBtn = document.getElementById("btn-submit-quiz-top");
    const bottomBtn = document.getElementById("btn-submit-quiz-bottom");

    const [ansNum, totNum] = metrics.quizAnswered.split("/").map(Number);
    if (ansNum < totNum) {
      const proceed = window.confirm(
        `Henüz ${totNum} sorudan ${ansNum} tanesini yanıtladınız. Mevcut yanıtlarınızı Google Sheets'e kaydetmek istiyor musunuz?`
      );
      if (!proceed) return;
    }

    [topBtn, bottomBtn].forEach(function (b) {
      if (b) {
        b.disabled = true;
        b.innerHTML = '<i class="ti ti-loader animate-spin" aria-hidden="true"></i><span>Gönderiliyor...</span>';
      }
    });

    saveLocalSummary(metrics);
    const result = await syncToGoogleSheets(metrics, true);

    const nowStr = new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    if (result && result.status === "ok") {
      if (statusMsg) {
        statusMsg.style.color = "var(--positive-text)";
        statusMsg.style.fontWeight = "700";
        statusMsg.textContent = `✓ Sonuçlarınız (${metrics.quizScore} · ${metrics.successRate}) saat ${nowStr} itibarıyla Google Sheets'e kaydedildi.`;
      }
      [topBtn, bottomBtn].forEach(function (b) {
        if (b) {
          b.disabled = false;
          b.innerHTML = '<i class="ti ti-check" aria-hidden="true"></i><span>Kaydedildi</span>';
        }
      });
    } else {
      const errDetail = result && result.message ? result.message : "Sunucu yanıt vermedi.";
      if (statusMsg) {
        statusMsg.style.color = "var(--error-text)";
        statusMsg.style.fontWeight = "700";
        statusMsg.textContent = `✕ Kayıt başarısız: ${errDetail}`;
      }
      [topBtn, bottomBtn].forEach(function (b) {
        if (b) {
          b.disabled = false;
          b.innerHTML = '<i class="ti ti-refresh" aria-hidden="true"></i><span>Tekrar Dene</span>';
        }
      });
    }
  }

  function handleInteractionCheck() {
    setTimeout(function () {
      injectSubmitQuizUI();
      const metrics = readLiveMetrics(false);
      saveLocalSummary(metrics);
      if (metrics.isComplete || metrics.tfScore === "3/3" || metrics.cardsStat === "7/7") {
        syncToGoogleSheets(metrics, false);
      }
    }, 200);
  }

  function bootTracker() {
    enhanceHeaderUI();
    injectSubmitQuizUI();
    setTimeout(injectSubmitQuizUI, 400);
    const initialMetrics = readLiveMetrics(false);
    saveLocalSummary(initialMetrics);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootTracker);
  } else {
    bootTracker();
  }

  document.addEventListener("click", function (e) {
    if (e.target && e.target.closest("button")) {
      handleInteractionCheck();
    }
  });
})();