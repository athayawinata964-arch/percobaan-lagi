// target.js
let peer = null;
let conn = null;
let localStream = null;
let call = null;
let flashEnabled = false;
let currentFacingMode = "environment";
let logDiv = document.getElementById('log');
let camStatus = document.getElementById('camStatus');

function addLog(msg, isError = false) {
    let d = document.createElement('div');
    d.innerHTML = `❯ ${msg}`;
    if (isError) d.style.color = '#f88';
    logDiv.appendChild(d);
    logDiv.scrollTop = logDiv.scrollHeight;
    console.log(msg);
}

// Generate kode 6 digit acak
function generateCode() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}
let targetCode = generateCode();
document.getElementById('myCode').innerText = targetCode;

// Inisialisasi Peer dengan ID = kode angka
peer = new Peer(targetCode, {
    config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }
});
peer.on('open', id => addLog(`Target siap, kode: ${id}`));
peer.on('connection', incomingConn => {
    conn = incomingConn;
    addLog("Controller terhubung!");
    setupDataChannel(conn);
});
peer.on('call', async incomingCall => {
    addLog("Controller meminta video...");
    if (localStream) {
        incomingCall.answer(localStream);
        call = incomingCall;
        addLog("✅ Video stream dikirim ke controller");
        camStatus.innerText = "Kamera: STREAMING";
    } else {
        addLog("❌ Kamera belum aktif, tolong izinkan kamera dulu", true);
        incomingCall.close();
    }
});
peer.on('error', err => {
    if (err.type === 'unavailable-id') {
        targetCode = generateCode();
        document.getElementById('myCode').innerText = targetCode;
        addLog(`Kode bentrok, generate ulang: ${targetCode}`);
        peer.destroy();
        initPeer();
    } else {
        addLog(`Peer error: ${err.message}`, true);
    }
});

function initPeer() {
    peer = new Peer(targetCode, {
        config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }
    });
    // ... (sama seperti di atas, tapi agar tidak panjang, kita reload saja)
    location.reload();
}

function setupDataChannel(connection) {
    connection.on('data', async (data) => {
        if (data.type === 'command') {
            addLog(`📩 Perintah: ${data.cmd}`);
            await handleCommand(data.cmd);
        }
    });
    connection.on('close', () => addLog("Controller putus"));
}

async function handleCommand(cmd) {
    switch(cmd) {
        case 'toggleFlash':
            await toggleFlash();
            break;
        case 'getLocation':
            sendLocation();
            break;
        case 'sos':
            triggerSOS();
            break;
        default:
            addLog(`Perintah tidak dikenal: ${cmd}`);
    }
}

async function toggleFlash() {
    if (!localStream) {
        addLog("Kamera belum aktif, tidak bisa flash", true);
        return;
    }
    const track = localStream.getVideoTracks()[0];
    if (!track.getCapabilities().torch) {
        addLog("Device tidak mendukung flash", true);
        return;
    }
    flashEnabled = !flashEnabled;
    await track.applyConstraints({ advanced: [{ torch: flashEnabled }] });
    addLog(`Flash ${flashEnabled ? "ON" : "OFF"}`);
}

function sendLocation() {
    if (!navigator.geolocation) {
        addLog("Geolocation tidak didukung browser", true);
        return;
    }
    navigator.geolocation.getCurrentPosition(pos => {
        let lat = pos.coords.latitude;
        let lng = pos.coords.longitude;
        if (conn && conn.open) {
            conn.send({ type: 'location', lat: lat, lng: lng });
            addLog(`Lokasi dikirim: ${lat}, ${lng}`);
        }
    }, err => {
        addLog(`Gagal ambil lokasi: ${err.message}`, true);
        if (conn) conn.send({ type: 'error', msg: err.message });
    });
}

function triggerSOS() {
    addLog("🚨 SOS DITERIMA! Menyalakan flash + alarm...");
    // Flash (jika kamera aktif)
    if (localStream) {
        const track = localStream.getVideoTracks()[0];
        if (track && track.getCapabilities().torch) {
            track.applyConstraints({ advanced: [{ torch: true }] }).then(() => {
                setTimeout(() => {
                    track.applyConstraints({ advanced: [{ torch: false }] });
                }, 3000);
            });
        }
    }
    // Alarm suara keras (menggunakan Web Audio)
    try {
        let audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        let oscillator = audioCtx.createOscillator();
        let gain = audioCtx.createGain();
        oscillator.connect(gain);
        gain.connect(audioCtx.destination);
        oscillator.frequency.value = 880;
        gain.gain.value = 0.5;
        oscillator.start();
        // Matikan suara setelah 3 detik
        setTimeout(() => {
            oscillator.stop();
            audioCtx.close();
        }, 3000);
    } catch(e) {
        // Fallback: play nada dari HTMLAudioElement
        let audio = new Audio('data:audio/wav;base64,U3RlYWx0aCBzb3VuZA=='); // dummy
        audio.play().catch(er => addLog("Tidak bisa memutar suara (autoplay policy)"));
    }
    addLog("SOS selesai");
}

// Tombol izinkan kamera
document.getElementById('allowCameraBtn').onclick = async () => {
    try {
        let stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { exact: currentFacingMode } },
            audio: false
        });
        localStream = stream;
        document.getElementById('localVideo').srcObject = stream;
        camStatus.innerText = "Kamera: AKTIF (siap streaming)";
        addLog("Kamera aktif, controller sekarang bisa memanggil video");
    } catch(err) {
        addLog(`Gagal akses kamera: ${err.message}`, true);
    }
};