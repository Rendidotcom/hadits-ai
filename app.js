//----------------------------------------------------
// Hadits AI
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

input.addEventListener("keydown", function(e){

if(e.key==="Enter"){
cari();
}

});

//----------------------------------------------------
// Cari Hadits
//----------------------------------------------------

async function cari(){

const keyword=input.value.trim();

if(keyword===""){

alert("Masukkan teks Arab.");

return;

}

statusText.innerHTML="⏳ Mencari hadits...";

try{

const response=await fetch(
API_URL+"?keyword="+encodeURIComponent(keyword)
);

const json=await response.json();

if(!json.success){

hasil.innerHTML="<h2>Hadits tidak ditemukan.</h2>";

statusText.innerHTML="❌ Tidak ditemukan";

return;

}

tampilkan(json.data);

statusText.innerHTML="✅ Hadits ditemukan";

}catch(err){

console.log(err);

statusText.innerHTML="❌ Gagal terhubung";

}

}

//----------------------------------------------------
// Tampilkan
//----------------------------------------------------

function tampilkan(data){

hasil.innerHTML=`

<div class="result-card">

<h2>${data.judul}</h2>

<div class="info">
<b>Kitab :</b>
${data.kitab}
</div>

<div class="info">
<b>Bab :</b>
${data.bab}
</div>

<div class="info">
<b>Nomor :</b>
${data.nomor}
</div>

<div class="info">
<b>Perawi :</b>
${data.perawi}
</div>

<div class="score">

Skor :
${data.score}%

</div>

<div class="arab">

${data.matan}

</div>

<div class="translation">

<b>Terjemah</b>

<br><br>

${data.terjemah}

</div>

<div class="explanation">

<b>Penjelasan</b>

<br><br>

${data.penjelasan}

</div>

</div>

`;

}

//----------------------------------------------------
// Speech Recognition
//----------------------------------------------------

const SpeechRecognition=
window.SpeechRecognition||
window.webkitSpeechRecognition;

let recognition=null;

if(SpeechRecognition){

recognition=new SpeechRecognition();

recognition.lang="ar-SA";

recognition.continuous=false;

recognition.interimResults=false;

recognition.maxAlternatives=1;

recognition.onstart=function(){

statusText.innerHTML="🎤 Mendengarkan...";

};

recognition.onresult=function(event){

const text=
event.results[0][0].transcript;

input.value=text;

statusText.innerHTML="✔ Teks dikenali";

cari();

};

recognition.onerror=function(e){

statusText.innerHTML=
"❌ "+e.error;

};

recognition.onend=function(){

console.log("selesai");

};

}

//----------------------------------------------------
// Start Mic
//----------------------------------------------------

function startRecognition(){

if(!recognition){

alert(
"Browser tidak mendukung Speech Recognition."
);

return;

}

recognition.start();

}
