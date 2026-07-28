//----------------------------------------------------
// Hadits AI Frontend
//----------------------------------------------------

const input = document.getElementById("inputArab");
const hasil = document.getElementById("hasil");
const statusText = document.getElementById("status");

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

//----------------------------------------------------
// Cari Hadits
//----------------------------------------------------

async function cari() {

  const keyword = input.value.trim();

  if (keyword === "") {

    alert("Masukkan teks Arab.");

    return;

  }

  statusText.innerHTML = "⏳ Mencari hadits...";

  hasil.innerHTML = "";

  try {

    const response = await fetch(

      CONFIG.API_URL +
      "?keyword=" +
      encodeURIComponent(keyword)

    );

    const json = await response.json();

    if (!json.success) {

      hasil.innerHTML = `

        <div class="result-card">

          <h2>Hadits tidak ditemukan</h2>

        </div>

      `;

      statusText.innerHTML = "❌ Hadits tidak ditemukan";

      return;

    }

    tampilkan(json.data);

    statusText.innerHTML = "✅ Hadits ditemukan";

  }

  catch (err) {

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
// Tampilkan Hadits
//----------------------------------------------------

function tampilkan(data) {

  hasil.innerHTML = `

<div class="result-card">

<h2>${data.judul}</h2>

<div class="info">
<b>Kitab :</b> ${data.kitab}
</div>

<div class="info">
<b>Bab :</b> ${data.bab}
</div>

<div class="info">
<b>Nomor :</b> ${data.nomor}
</div>

<div class="info">
<b>Perawi :</b> ${data.perawi}
</div>

<div class="score">

🎯 Tingkat Kemiripan

<b>${data.score}%</b>

</div>

<div class="arab">

${data.matan}

</div>

<div class="translation">

<h3>Terjemah</h3>

${data.terjemah}

</div>

<div class="explanation">

<h3>Penjelasan</h3>

${data.penjelasan}

</div>

</div>

`;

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

    statusText.innerHTML = "🎤 Silakan membaca hadits...";

  };

  recognition.onresult = function (event) {

    const text = event.results[0][0].transcript;

    input.value = text;

    statusText.innerHTML = "✔ Suara dikenali";

    cari();

  };

  recognition.onerror = function (event) {

    console.error(event);

    statusText.innerHTML = "❌ Error : " + event.error;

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

    alert("Browser tidak mendukung Speech Recognition.");

    return;

  }

  recognition.start();

}
