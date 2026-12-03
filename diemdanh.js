// ==========================================================================
// MODULE QR ĐỘNG 10 GIÂY DUY NHẤT + GPS + CTV ĐIỂM DANH
// ==========================================================================
let studentQrScanner = null;
let capturedQrString = "";
let ctvSession = { code: "", name: "", salt: "", requireCheckout: false, attendees: [] };
let qrTimerInterval = null;
let currentQrSlot = -1;

function updateStudentQrButtons(d) {
  const btnScan = document.getElementById('btnStudentScanQr');
  const lblSub = document.getElementById('lblScanQrSub');
  if (!btnScan || !lblSub) return;

  if (d.diemdanh) {
    btnScan.className = "btn-qr-scan done";
    btnScan.disabled = true;
    btnScan.children[0].innerText = "✓ ĐÃ HOÀN TẤT ĐIỂM DANH";
    lblSub.innerText = d.checkoutTime
      ? `Check-in: ${d.checkinTime} • Check-out: ${d.checkoutTime}`
      : `Đã ghi nhận lúc ${d.checkinTime}`;
  } else if (d.checkinTime) {
    btnScan.className = "btn-qr-scan checkout";
    btnScan.disabled = false;
    btnScan.children[0].innerText = "🏁 QUÉT QR CHECK-OUT CUỐI GIỜ";
    lblSub.innerText = `Đã Check-in lúc ${d.checkinTime} • Bấm để quét Check-out`;
  } else {
    btnScan.className = "btn-qr-scan checkin";
    btnScan.disabled = false;
    btnScan.children[0].innerText = "📷 QUÉT MÃ QR ĐIỂM DANH";
    lblSub.innerText = "Soi camera vào mã QR 10s tại hội trường";
  }
}

async function stopScannerCleanly() {
  if (studentQrScanner) {
    try {
      await studentQrScanner.stop();
      studentQrScanner.clear();
    } catch (e) {}
    studentQrScanner = null;
  }
}

function openStudentQrScanner() {
  if (!currentRegisteredData) return;
  capturedQrString = "";

  document.getElementById('scannerModalTitle').innerText =
    currentRegisteredData.checkinTime ? "🏁 Quét QR Check-out cuối giờ" : "📷 Quét QR Điểm danh";
  document.getElementById('qrScannedConfirmBox').style.display = 'none';
  document.getElementById('studentScannerModal').classList.add('active');

  studentQrScanner = new Html5Qrcode("studentQrReaderBox");
  studentQrScanner.start(
    { facingMode: "environment" },
    { fps: 12, qrbox: { width: 220, height: 220 } },
    async (decodedText) => {
      if (decodedText && decodedText.startsWith("UMPQR|")) {
        capturedQrString = decodedText.trim();
        await stopScannerCleanly();
        document.getElementById('qrScannedStudentInfo').innerText =
          `${currentRegisteredData.hoten} (${currentRegisteredData.mssv})`;
        document.getElementById('qrScannedConfirmBox').style.display = 'block';
      }
    }
  ).catch(() => {
    alert("Không thể mở Camera! Vui lòng cấp quyền Camera cho trình duyệt và thử lại.");
    closeStudentQrScanner();
  });
}

async function closeStudentQrScanner() {
  await stopScannerCleanly();
  document.getElementById('studentScannerModal').classList.remove('active');
}

function getCurrentGpsPromise() {
  return new Promise((resolve) => {
    if (!window.eventHasGpsLock || !navigator.geolocation) {
      return resolve(null);
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve("DENIED"),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  });
}

async function confirmScannedQrSubmit() {
  if (!capturedQrString || !currentRegisteredData) return;
  const btn = document.getElementById('btnConfirmScannedQr');
  btn.disabled = true;
  btn.innerText = "⏳ ĐANG XÁC THỰC VỊ TRÍ & MÃ QR...";

  const gpsData = await getCurrentGpsPromise();
  if (gpsData === "DENIED") {
    btn.disabled = false;
    btn.innerText = "XÁC NHẬN ĐIỂM DANH NGAY ✓";
    return alert("📍 Chương trình yêu cầu bật Vị trí (GPS) để xác thực tại địa điểm tổ chức. Vui lòng cấp quyền Vị trí và thử lại!");
  }

  const payload = {
    action: "studentScanQr",
    event: currentEvent,
    mssv: currentRegisteredData.mssv,
    qrCode: capturedQrString,
    gps: gpsData
  };

  fetch(GAS_API_URL, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  })
  .then(r => r.json())
  .then(res => {
    btn.disabled = false;
    btn.innerText = "XÁC NHẬN ĐIỂM DANH NGAY ✓";
    closeStudentQrScanner();

    if (res.success) {
      currentRegisteredData.checkinTime = res.checkinTime || currentRegisteredData.checkinTime;
      currentRegisteredData.checkoutTime = res.checkoutTime || currentRegisteredData.checkoutTime;
      currentRegisteredData.diemdanh = res.diemdanh;

      updateStudentQrButtons(currentRegisteredData);
      if (res.diemdanh) {
        document.getElementById('resAttend').innerHTML = `<span class="status-badge badge-attended">✓ ĐÃ ĐIỂM DANH</span>`;
      }
      showAlert(res.message, 'success');
    } else {
      showAlert(res.message || "Xác nhận QR thất bại!", 'danger');
    }
  })
  .catch(() => {
    fetch(`${GAS_API_URL}?action=checkMSSV&mssv=${encodeURIComponent(currentRegisteredData.mssv)}&event=${encodeURIComponent(currentEvent)}`, { redirect: "follow" })
      .then(r => r.json())
      .then(verifyRes => {
        btn.disabled = false;
        btn.innerText = "XÁC NHẬN ĐIỂM DANH NGAY ✓";
        closeStudentQrScanner();

        if (verifyRes.success && verifyRes.data && (verifyRes.data.checkinTime || verifyRes.data.diemdanh)) {
          currentRegisteredData = verifyRes.data;
          updateStudentQrButtons(currentRegisteredData);
          if (currentRegisteredData.diemdanh) {
            document.getElementById('resAttend').innerHTML = `<span class="status-badge badge-attended">✓ ĐÃ ĐIỂM DANH</span>`;
          }
          showAlert(`✅ Đã ghi nhận điểm danh lúc ${currentRegisteredData.checkoutTime || currentRegisteredData.checkinTime}!`, 'success');
        } else {
          showAlert("⚠️ Kết nối mạng chập chờn, vui lòng bấm quét lại!", 'warning');
        }
      })
      .catch(() => {
        btn.disabled = false;
        btn.innerText = "XÁC NHẬN ĐIỂM DANH NGAY ✓";
        closeStudentQrScanner();
        showAlert("⚠️ Kết nối mạng bị gián đoạn, vui lòng thử lại!", 'warning');
      });
  });
}

// ==========================================================================
// GIAO DIỆN ĐIỂM DANH DÀNH RIÊNG CHO CTV
// ==========================================================================
function openCtvLoginModal() {
  if (!currentEvent) return alert("Chưa xác định chương trình!");
  document.getElementById('ctvLoginModal').classList.add('active');
}

function closeCtvLoginModal() {
  document.getElementById('ctvLoginModal').classList.remove('active');
}

function submitCtvLogin() {
  const code = document.getElementById('inputCtvEventCode').value.trim().toUpperCase();
  const name = document.getElementById('inputCtvName').value.trim();

  if (!code || !name) return alert("Vui lòng nhập đầy đủ Mã chương trình và Tên CTV trực!");

  const btn = document.getElementById('btnCtvLoginSubmit');
  btn.disabled = true;
  btn.innerText = "⏳ ĐANG KIỂM TRA MÃ...";

  fetch(`${GAS_API_URL}?action=getCtvData&event=${encodeURIComponent(currentEvent)}&code=${encodeURIComponent(code)}`, { redirect: "follow" })
    .then(r => r.json())
    .then(res => {
      btn.disabled = false;
      btn.innerText = "MỞ GIAO DIỆN ĐIỂM DANH →";
      if (!res.success) return alert(res.message || "Mã chương trình không chính xác!");

      ctvSession = {
        code: code,
        name: name,
        salt: res.secretSalt,
        requireCheckout: res.requireCheckout,
        attendees: res.attendees || []
      };

      closeCtvLoginModal();
      clearAlert();

      document.getElementById('studentPortalCard').style.display = 'none';
      document.getElementById('btnOpenCtvHeader').style.display = 'none';
      document.getElementById('ctvWorkspaceCard').style.display = 'block';

      document.getElementById('lblActiveCtvName').innerText = name;
      document.getElementById('ctvEventTitle').innerText = res.title || currentEvent;

      const sessionSel = document.getElementById('ctvQrSessionSelect');
      const sessionGrp = document.getElementById('ctvQrSessionGroup');
      if (res.sessions && res.sessions.length > 0) {
        sessionSel.innerHTML = res.sessions.map(s => `<option value="${s}">${s}</option>`).join('');
        sessionGrp.style.display = 'block';
      } else {
        sessionGrp.style.display = 'none';
      }

      renderCtvStudentList();
      startDynamicQrLoop();
    })
    .catch(() => {
      btn.disabled = false;
      btn.innerText = "MỞ GIAO DIỆN ĐIỂM DANH →";
      alert("Lỗi kết nối máy chủ, vui lòng thử lại!");
    });
}

function exitCtvMode() {
  if (qrTimerInterval) clearInterval(qrTimerInterval);
  document.getElementById('ctvWorkspaceCard').style.display = 'none';
  document.getElementById('studentPortalCard').style.display = 'block';
  document.getElementById('btnOpenCtvHeader').style.display = 'inline-flex';
}

function switchCtvTab(tab) {
  const btnQr = document.getElementById('tabBtnQr');
  const btnList = document.getElementById('tabBtnList');
  const panelQr = document.getElementById('ctvTabQrPanel');
  const panelList = document.getElementById('ctvTabListPanel');

  if (tab === 'QR') {
    btnQr.classList.add('active');
    btnList.classList.remove('active');
    panelQr.style.display = 'block';
    panelList.style.display = 'none';
    refreshDynamicQrNow();
  } else {
    btnList.classList.add('active');
    btnQr.classList.remove('active');
    panelList.style.display = 'block';
    panelQr.style.display = 'none';
  }
}

async function sha256Hex16(str) {
  const buf = new TextEncoder().encode(str);
  const hashBuffer = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('').substring(0, 16).toUpperCase();
}

async function renderDynamicQrCode(slot) {
  const sessionGrp = document.getElementById('ctvQrSessionGroup');
  const sessionName = sessionGrp.style.display !== 'none' ? document.getElementById('ctvQrSessionSelect').value : "";

  const raw = `${currentEvent.trim().toLowerCase()}|${sessionName}|${slot}|${ctvSession.salt}`;
  const sig = await sha256Hex16(raw);
  const qrPayload = `UMPQR|${sessionName || "ALL"}|${slot}|${sig}`;

  const qrBox = document.getElementById('ctvDynamicQrBox');
  qrBox.innerHTML = "";
  new QRCode(qrBox, { text: qrPayload, width: 220, height: 220, correctLevel: QRCode.CorrectLevel.M });
}

function refreshDynamicQrNow() {
  currentQrSlot = Math.floor(Date.now() / 10000);
  renderDynamicQrCode(currentQrSlot);
}

function startDynamicQrLoop() {
  if (qrTimerInterval) clearInterval(qrTimerInterval);
  refreshDynamicQrNow();

  qrTimerInterval = setInterval(() => {
    const nowMs = Date.now();
    const slot = Math.floor(nowMs / 10000);
    const remain = 10 - Math.floor((nowMs % 10000) / 1000);
    document.getElementById('qrCountdownLabel').innerText = `⏳ Tự đổi mã sau: ${remain}s`;
    if (slot !== currentQrSlot) {
      currentQrSlot = slot;
      renderDynamicQrCode(slot);
    }
  }, 500);
}

function renderCtvStudentList() {
  const keyword = document.getElementById('ctvSearchInput').value.trim().toLowerCase();
  const list = ctvSession.attendees || [];

  document.getElementById('ctvStatDone').innerText = list.filter(x => x.diemdanh).length;
  document.getElementById('ctvStatTotal').innerText = list.length;

  const filtered = list.filter(x => x.mssv.toLowerCase().includes(keyword) || x.hoten.toLowerCase().includes(keyword));

  document.getElementById('ctvStudentListContainer').innerHTML = filtered.slice(0, 60).map(sv => {
    const isLocked = sv.diemdanh || (sv.checkinTime && !ctvSession.requireCheckout);
    const statusLabel = sv.diemdanh
      ? `✓ Đã điểm danh${sv.note ? ` (${sv.note})` : ''}`
      : (sv.checkinTime ? `⏳ Check-in ${sv.checkinTime}` : '');

    return `
      <div class="ctv-sv-row ${isLocked ? 'checked' : ''}">
        <div style="min-width: 0; flex: 1;">
          <div style="font-size: 13.5px; font-weight: 800; color: #0f172a;">${sv.hoten}</div>
          <div style="font-size: 11.5px; color: #475569; font-weight: 600;"><strong>${sv.mssv}</strong> • ${sv.lop}</div>
          ${sv.sessions ? `<div style="font-size: 11px; color: #0284c7; font-weight: 600;">📅 ${sv.sessions}</div>` : ''}
          ${sv.checkinTime ? `<div style="font-size: 10.5px; color: #15803d; font-weight: 700;">🕒 In: ${sv.checkinTime}${sv.checkoutTime ? ` | Out: ${sv.checkoutTime}` : ''}</div>` : ''}
        </div>
        ${isLocked
          ? `<span class="status-badge badge-attended" style="white-space: nowrap;">${statusLabel}</span>`
          : `<button type="button" class="btn-submit-main" onclick="ctvMarkPresent('${sv.mssv}')" style="padding: 8px 12px; font-size: 12px; background: #16a34a;">${sv.checkinTime ? 'Check-out' : 'Điểm danh'}</button>`
        }
      </div>
    `;
  }).join('') || `<div style="text-align: center; color: #64748b; padding: 18px; font-size: 12.5px;">Không tìm thấy sinh viên phù hợp</div>`;
}

function ctvMarkPresent(mssv) {
  showAlert(`⏳ Đang điểm danh cho ${mssv}...`, 'warning');
  fetch(GAS_API_URL, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "ctvCheckIn", event: currentEvent, code: ctvSession.code, ctvName: ctvSession.name, mssv: mssv })
  })
  .then(r => r.json())
  .then(res => {
    if (res.success) {
      showAlert(res.message, 'success');
      const found = ctvSession.attendees.find(x => x.mssv === mssv);
      if (found) {
        found.diemdanh = true;
        found.note = res.note;
        found.checkinTime = res.checkinTime || found.checkinTime;
        found.checkoutTime = res.checkoutTime || found.checkoutTime;
      }
      renderCtvStudentList();
    } else {
      showAlert(res.message || "Không thể điểm danh!", 'danger');
    }
  })
  .catch(() => showAlert("Lỗi kết nối mạng, vui lòng bấm lại!", 'danger'));
}

function submitCtvWalkIn() {
  const inputEl = document.getElementById('walkInMssvInput');
  const mssv = inputEl.value.replace(/['"\s]/g, '').toUpperCase();
  if (!mssv) return alert("Vui lòng nhập MSSV sinh viên tự do!");

  const sessionGrp = document.getElementById('ctvQrSessionGroup');
  const sessionName = sessionGrp.style.display !== 'none' ? document.getElementById('ctvQrSessionSelect').value : "";

  const btn = document.getElementById('btnAddWalkIn');
  btn.disabled = true; btn.innerText = "...";

  fetch(GAS_API_URL, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "ctvAddWalkIn", event: currentEvent, code: ctvSession.code, ctvName: ctvSession.name, mssv: mssv, session: sessionName })
  })
  .then(r => r.json())
  .then(res => {
    btn.disabled = false; btn.innerText = "Duyệt";
    if (res.success) {
      inputEl.value = "";
      showAlert(res.message, 'success');
      ctvSession.attendees.unshift(res.student);
      renderCtvStudentList();
    } else {
      showAlert(res.message || "Không thể duyệt sinh viên này!", 'danger');
    }
  })
  .catch(() => { btn.disabled = false; btn.innerText = "Duyệt"; showAlert("Lỗi mạng, vui lòng thử lại!", 'danger'); });
}

window.addEventListener('click', (e) => {
  if (e.target === document.getElementById('ctvLoginModal')) closeCtvLoginModal();
  if (e.target === document.getElementById('feedbackModal')) closeFeedbackModal();
});