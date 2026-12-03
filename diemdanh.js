// ==========================================================================
// MODULE QR ĐỘNG 10 GIÂY + CẢNH BÁO TÂM LÝ + CTV ĐIỂM DANH (KHÔNG GPS)
// ==========================================================================
let studentQrScanner = null;
let activeScanMode = "CHECKIN";
let capturedQrString = "";
let ctvSession = { code: "", name: "", salt: "", requireCheckout: false, attendees: [] };
let qrTimerInterval = null;
let currentQrSlot = -1;

function renderAttendStatusBadge(d) {
  const el = document.getElementById('resAttend');
  if (!el) return;

  if (d.checkinTime && d.checkoutTime) {
    el.innerHTML = `<span class="status-badge badge-attended">✓ ĐÃ ĐIỂM DANH</span>`;
  } else if (d.checkinTime) {
    el.innerHTML = `<span class="status-badge" style="background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd;">⏳ Đã Check-in</span>`;
  } else if (d.diemdanh) {
    el.innerHTML = `<span class="status-badge badge-attended">✓ ĐÃ ĐIỂM DANH</span>`;
  } else {
    el.innerHTML = `<span class="status-badge badge-pending">Chưa điểm danh</span>`;
  }
}

function updateStudentQrButtons(d) {
  renderAttendStatusBadge(d);

  const btnIn = document.getElementById('btnStudentCheckin');
  const lblIn = document.getElementById('lblCheckinTime');
  const btnOut = document.getElementById('btnStudentCheckout');
  const lblOut = document.getElementById('lblCheckoutTime');
  const psychBox = document.getElementById('psychWarningBox');
  if (!btnIn || !btnOut) return;

  // Nút Check-in đầu giờ
  if (d.checkinTime) {
    btnIn.className = "btn-qr-scan done";
    btnIn.disabled = true;
    btnIn.children[0].innerText = "✓ Đã Check-in";
    lblIn.innerText = `Lúc ${d.checkinTime}`;
    if (psychBox) psychBox.style.display = "flex";
  } else {
    btnIn.className = "btn-qr-scan checkin";
    btnIn.disabled = false;
    btnIn.children[0].innerText = "📲 Check-in đầu giờ";
    lblIn.innerText = "Bấm để quét QR";
    if (psychBox) psychBox.style.display = "none";
  }

  // Nút Check-out cuối giờ (luôn mở để sinh viên quét Check-out cuối giờ)
  if (d.checkoutTime) {
    btnOut.className = "btn-qr-scan done";
    btnOut.disabled = true;
    btnOut.children[0].innerText = "✓ Đã Check-out";
    lblOut.innerText = `Lúc ${d.checkoutTime}`;
  } else {
    btnOut.className = "btn-qr-scan checkout";
    btnOut.disabled = false;
    btnOut.children[0].innerText = "🏁 Check-out cuối giờ";
    lblOut.innerText = "Bấm để quét QR";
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

function openStudentQrScanner(mode) {
  if (!currentRegisteredData) return;
  activeScanMode = mode || (currentRegisteredData.checkinTime ? "CHECKOUT" : "CHECKIN");
  capturedQrString = "";

  document.getElementById('scannerModalTitle').innerText =
    activeScanMode === 'CHECKIN' ? "📷 Quét QR Check-in đầu giờ" : "🏁 Quét QR Check-out cuối giờ";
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
          `${currentRegisteredData.hoten} (${currentRegisteredData.mssv}) — ${activeScanMode === 'CHECKIN' ? 'Check-in đầu giờ' : 'Check-out cuối giờ'}`;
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

function confirmScannedQrSubmit() {
  if (!capturedQrString || !currentRegisteredData) return;
  const btn = document.getElementById('btnConfirmScannedQr');
  btn.disabled = true;
  btn.innerText = "⏳ ĐANG XÁC NHẬN...";

  const payload = {
    action: "studentScanQr",
    event: currentEvent,
    mssv: currentRegisteredData.mssv,
    mode: activeScanMode,
    qrCode: capturedQrString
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
      showAlert(res.message, 'success');
    } else {
      showAlert(res.message || "Xác nhận QR thất bại!", 'danger');
    }
  })
  .catch(() => {
    // Tự động kiểm tra chéo trên Sheet nếu mạng chập chờn
    fetch(`${GAS_API_URL}?action=checkMSSV&mssv=${encodeURIComponent(currentRegisteredData.mssv)}&event=${encodeURIComponent(currentEvent)}`, { redirect: "follow" })
      .then(r => r.json())
      .then(verifyRes => {
        btn.disabled = false;
        btn.innerText = "XÁC NHẬN ĐIỂM DANH NGAY ✓";
        closeStudentQrScanner();

        if (verifyRes.success && verifyRes.data && (verifyRes.data.checkinTime || verifyRes.data.diemdanh)) {
          currentRegisteredData = verifyRes.data;
          updateStudentQrButtons(currentRegisteredData);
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

  document.getElementById('ctvStatDone').innerText = list.filter(x => x.diemdanh || (x.checkinTime && x.checkoutTime)).length;
  document.getElementById('ctvStatTotal').innerText = list.length;

  const filtered = list.filter(x => x.mssv.toLowerCase().includes(keyword) || x.hoten.toLowerCase().includes(keyword));

  document.getElementById('ctvStudentListContainer').innerHTML = filtered.slice(0, 60).map(sv => {
    const isFullyDone = Boolean(sv.checkinTime && sv.checkoutTime);
    const hasCheckinOnly = Boolean(sv.checkinTime && !sv.checkoutTime);

    let rowStyle = "background: #ffffff; border-color: #e2e8f0;";
    let actionHtml = "";

    if (isFullyDone) {
      // Hoàn tất đủ 2 lượt -> Huy hiệu xanh lá, khóa thao tác
      rowStyle = "background: #f0fdf4; border-color: #bbf7d0;";
      actionHtml = `<span class="status-badge badge-attended" style="white-space: nowrap;">✓ Đủ 2 lượt (${sv.note || 'OK'})</span>`;
    } else if (hasCheckinOnly) {
      // Lượt 2: Đã Check-in -> Nút Check-out tông xanh lá dịu
      rowStyle = "background: #f8fafc; border-color: #bae6fd;";
      actionHtml = `<button type="button" onclick="ctvMarkPresent('${sv.mssv}')" style="padding: 7px 13px; font-size: 11.5px; font-weight: 800; border-radius: 10px; background: #dcfce7; color: #15803d; border: 1.5px solid #86efac; cursor: pointer; white-space: nowrap;">Check-out</button>`;
    } else {
      // Lượt 1: Chưa điểm danh -> Nút Điểm danh tông xanh dương dịu, nhìn rõ là nút bấm được
      actionHtml = `<button type="button" onclick="ctvMarkPresent('${sv.mssv}')" style="padding: 7px 13px; font-size: 11.5px; font-weight: 800; border-radius: 10px; background: #e0f2fe; color: #0369a1; border: 1.5px solid #7dd3fc; cursor: pointer; white-space: nowrap;">Điểm danh</button>`;
    }

    return `
      <div class="ctv-sv-row" style="${rowStyle}">
        <div style="min-width: 0; flex: 1;">
          <div style="font-size: 13.5px; font-weight: 800; color: #0f172a;">${sv.hoten}</div>
          <div style="font-size: 11.5px; color: #475569; font-weight: 600;"><strong>${sv.mssv}</strong> • ${sv.lop}</div>
          ${sv.sessions ? `<div style="font-size: 11px; color: #0284c7; font-weight: 600;">📅 ${sv.sessions}</div>` : ''}
          ${sv.checkinTime ? `<div style="font-size: 10.5px; color: ${isFullyDone ? '#15803d' : '#0369a1'}; font-weight: 700;">🕒 In: ${sv.checkinTime}${sv.checkoutTime ? ` | Out: ${sv.checkoutTime}` : ''} ${sv.note ? `(${sv.note})` : ''}</div>` : ''}
        </div>
        ${actionHtml}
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
        found.note = res.note;
        found.checkinTime = res.checkinTime || found.checkinTime;
        found.checkoutTime = res.checkoutTime || found.checkoutTime;
        found.diemdanh = Boolean(found.checkinTime && found.checkoutTime);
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