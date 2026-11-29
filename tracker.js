/**
 * Aviation English I — Ortak Oturum Doğrulama ve İstatistik İzleyici (tracker.js)
 * Mevcut style.css ve Part 1–4 HTML yapılarıyla müdahalesiz çalışır.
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
      logoutBtn.textContent = "Çıkış";
      logoutBtn.onclick = function () {
        localStorage.removeItem(SESSION_STORAGE_KEY);
        window.location.href = "index.html";
      };
      indicator.parentNode.appendChild(logoutBtn);
    }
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

    const passStatus = answeredNum < totalQ
      ? `Devam Ediyor (${answeredNum}/${totalQ})`
      : (scoreNum >= 8 ? "Başarılı (Baraj Geçildi)" : "Tamamlandı (Baraj Altı)");

    return {
      cardsStat,
      quizScore: `${scoreNum}/${totalQ}`,
      quizAnswered: `${answeredNum}/${totalQ}`,
      tfScore: tfStat,
      passStatus,
      isComplete: answeredNum === totalQ
    };
  }

  function saveLocalSummary(metrics) {
    try {
      const all = JSON.parse(localStorage.getItem(PROGRESS_STORAGE_KEY) || "{}");
      if (!all[session.studentId]) all[session.studentId] = {};
      all[session.studentId][currentMod.id] = {
        ...metrics,
        updatedAt: new Date().toLocaleString("tr-TR")
      };
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(all));
    } catch (e) {}
  }

  async function syncToGoogleSheets(metrics, force) {
    if (!GOOGLE_SCRIPT_URL || GOOGLE_SCRIPT_URL.includes("BURAYA_")) return;
    const signature = `${metrics.cardsStat}|${metrics.quizScore}|${metrics.quizAnswered}|${metrics.tfScore}`;
    if (!force && signature === lastSyncedSignature) return;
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
          quizAnswered: metrics.quizAnswered,
          tfScore: metrics.tfScore,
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
    const initialMetrics = readLiveMetrics();
    saveLocalSummary(initialMetrics);
  });

  document.addEventListener("click", function (e) {
    if (e.target && e.target.closest("button")) {
      handleInteractionCheck();
    }
  });
})();
