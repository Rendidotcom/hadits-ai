//----------------------------------------------------
// Hadits AI Frontend — Kutubus Sittah
//----------------------------------------------------

const input = document.getElementById("inputArab");
const hasil = document.getElementById("hasil");
const statusText = document.getElementById("status");
const filterKitab = document.getElementById("filterKitab");
const filterSahih = document.getElementById("filterSahih");
const kitabSummary = document.getElementById("kitabSummary");

let currentResults = [];
let selectedIndex = 0;
let activeSearchController = null;
const clientSearchCache = new Map();

document
  .getElementById("btnCari")
  .addEventListener("click", cari);

document
  .getElementById("btnMic")
  .addEventListener("click", startRecognition);

input.addEventListener("keydown", function (e) {
  if (e.key === "Enter") {
    cari();
  }
});

filterKitab.addEventListener("change", function () {
  if (input.value.trim() !== "") {
    cari();
  }
});

filterSahih.addEventListener("change", function () {
  if (input.value.trim() !== "") {
    cari();
  }
});

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getGradeClass(statusSahih) {
  if (statusSahih === "sahih") return "green";
  if (statusSahih === "hasan") return "orange";
  if (statusSahih === "daif") return "red";
  return "";
}

//----------------------------------------------------
// Load Kutubus Sittah Manifest Summary
//----------------------------------------------------

async function loadKitabSummary() {
  if (!kitabSummary) return;
  try {
    const res = await fetch(CONFIG.BOOKS_URL);
    const json = await res.json();
    if (!json.success || !json.manifest) return;

    const m = json.manifest;
    const rows = m.books
      .map(
        (b) => `
        <div class="kitab-chip">
          <div class="kitab-chip-title">${escapeHtml(b.name)}</div>
          <div class="kitab-chip-meta">${b.total.toLocaleString("id-ID")} hadits • ${b.sahihCount.toLocaleString("id-ID")} sahih</div>
        </div>`
      )
      .join("");

    kitabSummary.innerHTML = `
      <div class="kitab-summary-header">
        📚 Kelengkapan Database Kutubus Sittah: <b>${m.totalHadits.toLocaleString("id-ID")} Hadits</b> (${m.totalKitab} Kitab Induk — 100% Teks Arab &amp; Terjemahan Indonesia)
      </div>
      <div class="kitab-grid">${rows}</div>
    `;
  } catch (err) {
    console.error("Gagal memuat ringkasan kitab:", err);
  }
}

loadKitabSummary();

//----------------------------------------------------
// Cari Hadits
//----------------------------------------------------

async function cari() {
  const keyword = input.value.trim();

  if (keyword === "") {
    statusText.innerHTML = "⚠️ Masukkan teks Arab, terjemahan Indonesia, atau nomor hadits.";
    input.focus();
    return;
  }

  const params = new URLSearchParams({
    keyword,
    kitab: filterKitab.value,
    sahih: filterSahih.value,
    limit: "15",
  });
  const cacheKey = params.toString();

  if (clientSearchCache.has(cacheKey)) {
    const cachedJson = clientSearchCache.get(cacheKey);
    if (!cachedJson.success || !cachedJson.data) {
      hasil.innerHTML = `
        <div class="result-card">
          <h2>Hadits tidak ditemukan</h2>
          <p class="info">${escapeHtml(cachedJson.message || "Coba kata kunci lain atau ubah filter kitab/derajat.")}</p>
        </div>
      `;
      statusText.innerHTML = "❌ Hadits tidak ditemukan";
      return;
    }
    currentResults = Array.isArray(cachedJson.results) && cachedJson.results.length > 0
      ? cachedJson.results
      : [cachedJson.data];
    selectedIndex = 0;
    renderResults(cachedJson.totalMatched || currentResults.length);
    statusText.innerHTML = `✅ Ditemukan ${cachedJson.totalMatched || currentResults.length} hadits yang cocok`;
    return;
  }

  if (activeSearchController) {
    activeSearchController.abort();
  }
  activeSearchController = new AbortController();

  statusText.innerHTML = "⏳ Mencari hadits di Kutubus Sittah...";
  hasil.innerHTML = "";

  try {
    const response = await fetch(`${CONFIG.API_URL}?${cacheKey}`, {
      signal: activeSearchController.signal,
    });
    const json = await response.json();

    if (clientSearchCache.size >= 100) {
      const oldestKey = clientSearchCache.keys().next().value;
      clientSearchCache.delete(oldestKey);
    }
    clientSearchCache.set(cacheKey, json);

    if (!json.success || !json.data) {
      hasil.innerHTML = `
        <div class="result-card">
          <h2>Hadits tidak ditemukan</h2>
          <p class="info">${escapeHtml(json.message || "Coba kata kunci lain atau ubah filter kitab/derajat.")}</p>
        </div>
      `;
      statusText.innerHTML = "❌ Hadits tidak ditemukan";
      return;
    }

    currentResults = Array.isArray(json.results) && json.results.length > 0
      ? json.results
      : [json.data];
    selectedIndex = 0;

    renderResults(json.totalMatched || currentResults.length);
    statusText.innerHTML = `✅ Ditemukan ${json.totalMatched || currentResults.length} hadits yang cocok`;
  } catch (err) {
    if (err && err.name === "AbortError") return;
    console.error(err);
    hasil.innerHTML = `
      <div class="result-card">
        <h2>Gagal menghubungi server.</h2>
      </div>
    `;
    statusText.innerHTML = "❌ Gagal terhubung";
  }
}

//----------------------------------------------------
// Tampilkan Hadits & Daftar Hasil
//----------------------------------------------------

function renderResults(totalMatched) {
  const data = currentResults[selectedIndex];
  if (!data) return;

  const gradeClass = getGradeClass(data.statusSahih);

  const listHtml =
    currentResults.length > 1
      ? `
      <div class="other-results">
        <h3>Hasil Pencarian Lainnya (${totalMatched} ditemukan, menampilkan ${currentResults.length} teratas):</h3>
        <div class="other-list">
          ${currentResults
            .map((item, idx) => {
              const cls = getGradeClass(item.statusSahih);
              const activeCls = idx === selectedIndex ? "active" : "";
              return `
                <button type="button" class="other-item ${activeCls}" data-idx="${idx}">
                  <span class="other-item-title">${escapeHtml(item.kitab)} No. ${escapeHtml(item.nomor)}</span>
                  <span class="other-item-meta">
                    <span class="${cls}">${escapeHtml(item.derajat)}</span> • Kemiripan ${escapeHtml(item.score)}%
                  </span>
                </button>
              `;
            })
            .join("")}
        </div>
      </div>
      `
      : "";

  hasil.innerHTML = `
    ${listHtml}
    <div class="result-card">

      <h2>${escapeHtml(data.judul)}</h2>

      <div class="info">
        <b>Kitab :</b> ${escapeHtml(data.kitab)}
      </div>

      <div class="info">
        <b>Bab / Pembahasan :</b> ${escapeHtml(data.bab)}
      </div>

      <div class="info">
        <b>Nomor :</b> ${escapeHtml(data.nomor)}
      </div>

      <div class="info">
        <b>Perawi :</b> ${escapeHtml(data.perawi)}
      </div>

      <div class="info">
        <b>Derajat / Riwayat :</b> <span class="${gradeClass}">${escapeHtml(data.derajat)}</span>
      </div>

      <div class="score">
        🎯 Tingkat Kemiripan
        <b>${escapeHtml(data.score)}%</b>
      </div>

      <div class="arab" lang="ar" dir="rtl">
        ${escapeHtml(data.matan)}
      </div>

      <div class="translation">
        <h3>Terjemah (Bahasa Indonesia)</h3>
        ${escapeHtml(data.terjemah)}
      </div>

      <div class="explanation">
        <h3>Keterangan Kitab &amp; Takhrij</h3>
        ${escapeHtml(data.penjelasan)}
      </div>

    </div>
  `;

  hasil.querySelectorAll(".other-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedIndex = Number(btn.getAttribute("data-idx")) || 0;
      renderResults(totalMatched);
    });
  });
}

//----------------------------------------------------
// Speech Recognition
//----------------------------------------------------

const SpeechRecognition =
  window.SpeechRecognition ||
  window.webkitSpeechRecognition;

let recognition = null;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "ar-SA";
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onstart = function () {
    statusText.innerHTML = "🎤 Silakan membaca hadits dalam bahasa Arab...";
  };

  recognition.onresult = function (event) {
    const text = event.results[0][0].transcript;
    input.value = text;
    statusText.innerHTML = "✔ Suara dikenali";
    cari();
  };

  recognition.onerror = function (event) {
    console.error(event);
    statusText.innerHTML = "❌ Error pengenalan suara: " + escapeHtml(event.error);
  };

  recognition.onend = function () {
    console.log("Speech Recognition selesai");
  };
}

//----------------------------------------------------
// Start Microphone
//----------------------------------------------------

function startRecognition() {
  if (!recognition) {
    statusText.innerHTML = "⚠️ Browser tidak mendukung Speech Recognition. Silakan ketik teks Arab atau Indonesia.";
    return;
  }

  recognition.start();
}
