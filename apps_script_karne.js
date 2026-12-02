/**
 * MEVCUT APPS SCRIPT KODUNUZA EKLENECEK KARNE & ANONİM SIRALAMA FONKSİYONLARI
 * Not: Mevcut doPost(e) fonksiyonunuza dokunmanıza gerek yoktur.
 * Eğer scriptinizde zaten bir doGet(e) varsa, içindeki action === 'getReport' bloğunu oraya ekleyin.
 */

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : "";
  if (action === "getReport") {
    const ogrenciNo = String(e.parameter.ogrenciNo || "").trim();
    return buildStudentReportJSON(ogrenciNo);
  }
  return ContentService.createTextOutput(JSON.stringify({ status: "OK", message: "Aviation English API Aktif" }))
    .setMimeType(ContentService.MimeType.JSON);
}

function buildStudentReportJSON(targetNo) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetStudents = ss.getSheetByName("Ogrenciler");
  const sheetResults = ss.getSheetByName("Sonuclar");

  // 1. Gerçek öğrencileri yükle (Demo ve Tester hesaplarını sıralama dışı bırak)
  const studentRows = sheetStudents.getDataRange().getValues();
  const realStudents = {}; // { ogrenciNo: adSoyad }

  for (let i = 1; i < studentRows.length; i++) {
    const no = String(studentRows[i][0] || "").trim();
    const name = String(studentRows[i][1] || "").trim();
    if (!no) continue;
    // Demo/Tester filtrelemesi
    if (no.startsWith("123456") || no.startsWith("234567") || name.toLowerCase().includes("demo") || name.toLowerCase().includes("tester")) {
      continue;
    }
    realStudents[no] = name;
  }

  if (!realStudents[targetNo]) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      message: "Kayıtlı öğrenci numarası bulunamadı. Lütfen numaranızı kontrol edin."
    })).setMimeType(ContentService.MimeType.JSON);
  }

  // Sabit modül listesi (Tablodaki isimlerle birebir eşleşir)
  const MODULE_LIST = [
    "Part 1 (Modül A–G)",
    "Part 2 (Modül H–M)",
    "Part 3 (Modül N–S)",
    "Part 4 (Modül T–Y)"
  ];

  // 2. Sonuçları öğrenci ve modül bazında tekilleştir (En iyi skoru al)
  const resultRows = sheetResults.getDataRange().getValues();
  // stats[no][modul] = { bestScore, cardsDone, cardsTotal, bestDY, dyTotal, attempts, lastDate }
  const stats = {};
  Object.keys(realStudents).forEach(no => { stats[no] = {}; });

  // Sınıf ortalaması için modül bazlı havuz
  const moduleScoresPool = {};
  MODULE_LIST.forEach(m => { moduleScoresPool[m] = []; });

  for (let i = 1; i < resultRows.length; i++) {
    const row = resultRows[i];
    const dateVal = row[0];
    const no = String(row[1] || "").trim();
    const modul = String(row[3] || "").trim();
    if (!realStudents[no] || !modul) continue;

    const cardsParsed = parseFraction(row[4]); // örn: "7/7" -> { num: 7, den: 7 }
    const scoreParsed = parseFraction(row[5]); // örn: "9/10" -> { num: 9, den: 10 }
    const dyParsed = parseFraction(row[7]);    // örn: "3/3" -> { num: 3, den: 3 }

    if (!stats[no][modul]) {
      stats[no][modul] = {
        bestScore: 0,
        cardsDone: 0,
        cardsTotal: cardsParsed.den || 7,
        bestDY: 0,
        dyTotal: dyParsed.den || 3,
        attempts: 0,
        lastDate: ""
      };
    }

    const rec = stats[no][modul];
    rec.attempts += 1;
    if (scoreParsed.num > rec.bestScore) rec.bestScore = scoreParsed.num;
    if (cardsParsed.num > rec.cardsDone) rec.cardsDone = cardsParsed.num;
    if (dyParsed.num > rec.bestDY) rec.bestDY = dyParsed.num;

    const dateStr = (dateVal instanceof Date)
      ? Utilities.formatDate(dateVal, Session.getScriptTimeZone(), "dd.MM.yyyy HH:mm")
      : String(dateVal || "");
    if (dateStr) rec.lastDate = dateStr;
  }

  // 3. Her öğrencinin toplam puanını hesapla (En çok modül çözüp yüksek puan alan öne geçer)
  const rankingList = [];
  Object.keys(realStudents).forEach(no => {
    let totalScore = 0;
    let totalDY = 0;
    let completedModules = 0;

    MODULE_LIST.forEach(m => {
      if (stats[no][m]) {
        totalScore += stats[no][m].bestScore;
        totalDY += stats[no][m].bestDY;
        completedModules += 1;
        moduleScoresPool[m].push(stats[no][m].bestScore);
      }
    });

    rankingList.push({
      no: no,
      totalScore: totalScore,
      totalDY: totalDY,
      completedModules: completedModules
    });
  });

  // Sıralama kuralı: 1) Toplam Puan (Azalan), 2) Tamamlanan Modül Sayısı (Azalan), 3) Toplam D/Y (Azalan)
  rankingList.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.completedModules !== a.completedModules) return b.completedModules - a.completedModules;
    return b.totalDY - a.totalDY;
  });

  // Eşit puana sahip öğrencilere aynı sıra numarasını ver (Standard Competition Ranking: 1, 2, 2, 4...)
  let currentRank = 1;
  for (let i = 0; i < rankingList.length; i++) {
    if (i > 0) {
      const prev = rankingList[i - 1];
      const curr = rankingList[i];
      if (curr.totalScore < prev.totalScore || curr.completedModules < prev.completedModules || curr.totalDY < prev.totalDY) {
        currentRank = i + 1;
      }
    }
    rankingList[i].rank = currentRank;
  }

  const targetRankObj = rankingList.find(item => item.no === targetNo);
  const activeStudents = rankingList.filter(item => item.totalScore > 0);
  const activeRankObj = activeStudents.find(item => item.no === targetNo);

  const totalRegistered = rankingList.length;
  const totalActive = activeStudents.length;
  const rankAll = targetRankObj ? targetRankObj.rank : totalRegistered;
  const rankActive = activeRankObj ? activeRankObj.rank : totalActive;
  const percentile = totalActive > 0 ? Math.max(1, Math.ceil((rankActive / totalActive) * 100)) : 100;

  // 4. Hedef öğrencinin modül detaylarını oluştur
  let passedModules = 0;
  let lastActivity = "";
  const modulesPayload = MODULE_LIST.map(m => {
    const rec = stats[targetNo][m];
    const pool = moduleScoresPool[m];
    const classAvg = pool.length > 0
      ? Number((pool.reduce((s, v) => s + v, 0) / pool.length).toFixed(1))
      : null;

    if (!rec) {
      return {
        name: m,
        attempted: false,
        bestScore: 0,
        cardsDone: 0,
        cardsTotal: 7,
        bestDY: 0,
        dyTotal: 3,
        attempts: 0,
        passed: false,
        classAvg: classAvg
      };
    }

    const passed = rec.bestScore >= 8;
    if (passed) passedModules += 1;
    if (rec.lastDate) lastActivity = rec.lastDate;

    return {
      name: m,
      attempted: true,
      bestScore: rec.bestScore,
      cardsDone: rec.cardsDone,
      cardsTotal: rec.cardsTotal,
      bestDY: rec.bestDY,
      dyTotal: rec.dyTotal,
      attempts: rec.attempts,
      passed: passed,
      classAvg: classAvg
    };
  });

  const completedCount = targetRankObj.completedModules;
  const accuracyPercent = completedCount > 0
    ? Math.round((targetRankObj.totalScore / (completedCount * 10)) * 100)
    : 0;

  // DİKKAT: Yanıtta HİÇBİR başka öğrencinin numarası veya adı yer almaz
  const responsePayload = {
    success: true,
    student: {
      ogrenciNo: targetNo,
      adSoyad: realStudents[targetNo]
    },
    summary: {
      totalScore: targetRankObj.totalScore,
      totalDY: targetRankObj.totalDY,
      completedModules: completedCount,
      passedModules: passedModules,
      accuracyPercent: accuracyPercent,
      lastActivity: lastActivity
    },
    ranking: {
      totalScore: targetRankObj.totalScore,
      rankAll: rankAll,
      totalRegistered: totalRegistered,
      rankActive: rankActive,
      totalActive: totalActive,
      percentile: percentile
    },
    modules: modulesPayload
  };

  return ContentService.createTextOutput(JSON.stringify(responsePayload))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Google Sheets'in "9/10" metnini Date objesine çevirme ihtimaline karşı güvenli ayrıştırıcı
 */
function parseFraction(val) {
  if (val instanceof Date) {
    // Örn: "09.10.2026" olarak tarihe dönüştüyse gün=pay, ay=payda (veya tersi)
    const day = val.getDate();
    const month = val.getMonth() + 1;
    return { num: Math.min(day, month), den: Math.max(day, month) };
  }
  const str = String(val || "").trim();
  if (str.includes("/")) {
    const parts = str.split("/");
    return {
      num: parseInt(parts[0], 10) || 0,
      den: parseInt(parts[1], 10) || 0
    };
  }
  const numOnly = parseInt(str, 10);
  return { num: isNaN(numOnly) ? 0 : numOnly, den: 10 };
}
