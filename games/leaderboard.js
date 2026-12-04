/**
 * StudentsWorkSpace — Ortak Oyun Liderlik Tablosu & Sıralama Modülü
 * Desteklenen Oyun ID'leri: 'b737_location', 'mel_dispatch', 'amm_sequencer'
 */
(function () {
  const SCRIPT_URL =
    "https://script.google.com/macros/s/AKfycby4ox92bkZEtvttlopOCVbmFAW3WPp3XE3HNc1JpuzLZEU6Qxf3d72NHeLtWAi_fVeO/exec";
  const SESSION_KEY = "ae1_student_session_v1";

  function getActiveSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function injectStyles() {
    if (document.getElementById("sws-lb-styles")) return;
    const style = document.createElement("style");
    style.id = "sws-lb-styles";
    style.textContent = `
      .sws-lb-box {
        margin-top: 14px;
        margin-bottom: 14px;
        background: rgba(15, 23, 42, 0.94);
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 12px;
        padding: 14px 16px;
        text-align: left;
        color: #f8fafc;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      .sws-lb-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        border-bottom: 1px solid #334155;
        padding-bottom: 8px;
        margin-bottom: 10px;
      }
      .sws-lb-title {
        font-size: 12px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.7px;
        color: #38bdf8;
      }
      .sws-lb-rank-pill {
        font-family: monospace;
        font-size: 11.5px;
        font-weight: 800;
        padding: 3px 9px;
        border-radius: 6px;
        background: rgba(245, 158, 11, 0.18);
        border: 1px solid rgba(245, 158, 11, 0.45);
        color: #fbbf24;
      }
      .sws-lb-form {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        margin-bottom: 10px;
      }
      .sws-lb-input {
        flex: 1;
        min-width: 160px;
        background: #1e293b;
        border: 1px solid #475569;
        color: #fff;
        padding: 9px 12px;
        border-radius: 8px;
        font-family: monospace;
        font-size: 13px;
        font-weight: 700;
      }
      .sws-lb-input:focus {
        outline: none;
        border-color: #38bdf8;
      }
      .sws-lb-btn {
        background: linear-gradient(135deg, #0ea5e9, #0284c7);
        color: #fff;
        border: none;
        padding: 9px 16px;
        border-radius: 8px;
        font-size: 12.5px;
        font-weight: 800;
        cursor: pointer;
        white-space: nowrap;
      }
      .sws-lb-btn:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }
      .sws-lb-status {
        font-size: 12px;
        margin-bottom: 8px;
        line-height: 1.4;
      }
      .sws-lb-list {
        display: flex;
        flex-direction: column;
        gap: 5px;
        max-height: 185px;
        overflow-y: auto;
      }
      .sws-lb-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        padding: 6px 10px;
        border-radius: 7px;
        background: rgba(30, 41, 59, 0.72);
        border: 1px solid rgba(148, 163, 184, 0.14);
        font-size: 12px;
        font-family: monospace;
      }
      .sws-lb-row.me {
        background: rgba(2, 132, 199, 0.25);
        border-color: #38bdf8;
      }
      .sws-lb-medal {
        font-weight: 900;
        min-width: 28px;
        color: #94a3b8;
      }
      .sws-lb-row:nth-child(1) .sws-lb-medal { color: #fbbf24; }
      .sws-lb-row:nth-child(2) .sws-lb-medal { color: #e2e8f0; }
      .sws-lb-row:nth-child(3) .sws-lb-medal { color: #d97706; }
    `;
    document.head.appendChild(style);
  }

  function renderRows(listEl, rows) {
    if (!rows || rows.length === 0) {
      listEl.innerHTML =
        '<div style="font-size:12px; color:#94a3b8; text-align:center; padding:8px;">Henüz skor kaydı yok. İlk rekoru sen kaydet!</div>';
      return;
    }
    listEl.innerHTML = rows
      .map((item) => {
        const medal =
          item.rank === 1
            ? "🥇 #1"
            : item.rank === 2
              ? "🥈 #2"
              : item.rank === 3
                ? "🥉 #3"
                : `#${item.rank}`;
        return `
          <div class="sws-lb-row ${item.isCurrentUser ? "me" : ""}">
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="sws-lb-medal">${medal}</span>
              <strong style="color:#fff;">${item.displayName}${item.isCurrentUser ? " (Sen)" : ""}</strong>
            </div>
            <div style="display:flex; align-items:center; gap:10px;">
              <span style="color:#94a3b8; font-size:11px;">${item.accuracy} · ${item.durationSec}s</span>
              <strong style="color:#38bdf8;">${item.score} pts</strong>
            </div>
          </div>
        `;
      })
      .join("");
  }

  /**
   * Oyun sonu ekranına liderlik tablosu ve skor kayıt kutusunu yerleştirir.
   */
  window.mountGameLeaderboard = async function (opts) {
    injectStyles();
    const container = document.getElementById(opts.containerId);
    if (!container) return;

    const session = getActiveSession();
    const savedId = session && session.studentId ? String(session.studentId) : "";

    container.innerHTML = `
      <div class="sws-lb-box">
        <div class="sws-lb-header">
          <span class="sws-lb-title">🏆 Sınıf Liderlik Tablosu (Top 10)</span>
          <span class="sws-lb-rank-pill" id="sws-lb-rank-badge">Sıralama Yükleniyor...</span>
        </div>

        <form class="sws-lb-form" id="sws-lb-form">
          <input
            type="text"
            inputmode="numeric"
            id="sws-lb-id-input"
            class="sws-lb-input"
            placeholder="Öğrenci Numaranız (Örn. 1140410353)"
            value="${savedId}"
            required
          />
          <button type="submit" class="sws-lb-btn" id="sws-lb-save-btn">
            Skorumu Kaydet (${opts.score} pts)
          </button>
        </form>

        <div class="sws-lb-status" id="sws-lb-status" style="color:#94a3b8;">
          ${savedId ? `Aktif oturum algılandı (${session.studentName}). Skoru kaydetmek için düğmeye basın.` : "Sıralamaya girmek için öğrenci numaranızı girip kaydedin."}
        </div>

        <div class="sws-lb-list" id="sws-lb-list"></div>
      </div>
    `;

    const rankBadge = document.getElementById("sws-lb-rank-badge");
    const statusEl = document.getElementById("sws-lb-status");
    const listEl = document.getElementById("sws-lb-list");
    const formEl = document.getElementById("sws-lb-form");
    const idInput = document.getElementById("sws-lb-id-input");
    const saveBtn = document.getElementById("sws-lb-save-btn");

    // 1. Mevcut Top 10 listesini getir
    try {
      const q = `${SCRIPT_URL}?action=getLeaderboard&gameId=${encodeURIComponent(opts.gameId)}&studentId=${encodeURIComponent(savedId)}&_t=${Date.now()}`;
      const res = await fetch(q, { method: "GET", redirect: "follow" });
      const data = await res.json();
      if (data.status === "ok") {
        renderRows(listEl, data.leaderboard);
        rankBadge.textContent = data.rank
          ? `Mevcut Sıran: #${data.rank} / ${data.totalPlayers}`
          : `Toplam ${data.totalPlayers} Oyuncu`;
      }
    } catch (e) {
      rankBadge.textContent = "Çevrimdışı";
    }

    // 2. Skor kaydetme işlemi
    formEl.addEventListener("submit", async (e) => {
      e.preventDefault();
      const stId = (idInput.value || "").trim();
      if (!stId) return;

      saveBtn.disabled = true;
      saveBtn.textContent = "Kaydediliyor...";
      statusEl.style.color = "#38bdf8";
      statusEl.textContent = "Öğrenci numarası doğrulanıyor ve sıralama güncelleniyor...";

      try {
        const submitUrl =
          `${SCRIPT_URL}?action=submitScore` +
          `&gameId=${encodeURIComponent(opts.gameId)}` +
          `&studentId=${encodeURIComponent(stId)}` +
          `&score=${encodeURIComponent(opts.score)}` +
          `&accuracy=${encodeURIComponent(opts.accuracy || "-")}` +
          `&durationSec=${encodeURIComponent(opts.durationSec || 0)}` +
          `&_t=${Date.now()}`;

        const res = await fetch(submitUrl, { method: "GET", redirect: "follow" });
        const data = await res.json();

        if (data.status === "ok") {
          renderRows(listEl, data.leaderboard);
          rankBadge.textContent = `Sıran: #${data.rank} / ${data.totalPlayers}`;
          statusEl.style.color = "#4ade80";
          statusEl.innerHTML = data.isNewRecord
            ? `🎉 <strong>Yeni Kişisel Rekor (${data.bestScore} pts)!</strong> Genel sıralamada <strong>#${data.rank}</strong>. sıradasın.`
            : `✓ Kayıt doğrulandı (${data.displayName}). En yüksek rekorun: <strong>${data.bestScore} pts</strong> (Sıran: <strong>#${data.rank}</strong>).`;
          saveBtn.textContent = "Kaydedildi ✓";
        } else {
          statusEl.style.color = "#f87171";
          statusEl.textContent = "✕ " + (data.message || "Kayıt başarısız.");
          saveBtn.disabled = false;
          saveBtn.textContent = `Skorumu Kaydet (${opts.score} pts)`;
        }
      } catch (err) {
        statusEl.style.color = "#f87171";
        statusEl.textContent = "Bağlantı hatası: " + err.message;
        saveBtn.disabled = false;
        saveBtn.textContent = `Skorumu Kaydet (${opts.score} pts)`;
      }
    });
  };
})();
