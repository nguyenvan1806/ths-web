/**
 * =========================================================================
 *  app.js — LOGIC TRUNG TÂM (ES MODULE)
 *  Dùng chung cho DB_V2.html (Login/Register/Forgot) và index_V2.html (Dashboard)
 *
 *  - Firebase Authentication: login / register / forgot password / logout
 *  - Firebase Realtime Database: đọc realtime sensors/temperature, sensors/humidity, sensors/soil
 *  - ThingSpeak: CHỈ dùng để lấy lịch sử + vẽ biểu đồ Chart.js (KHÔNG dùng cho card realtime)
 *
 *  File này được nạp bằng <script type="module" src="app.js"></script>
 *  Mỗi khối chức năng tự kiểm tra sự tồn tại của phần tử DOM tương ứng
 *  trước khi gắn sự kiện, nên dùng an toàn trên cả 2 trang.
 * =========================================================================
 */

/* =========================================================================
 * 0. FIREBASE INIT (DÙNG CHUNG: Auth + Realtime Database)
 * ========================================================================= */
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getDatabase,
  ref,
  onValue,
  query,
  limitToLast,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";

// ⚠️ THAY THẾ BẰNG THÔNG SỐ FIREBASE CỦA BẠN (lấy từ Firebase Console > Project settings)
const firebaseConfig = {
  apiKey: "AIzaSyCuPVFs3f7fZu02MzaMzGTGBgFUBdaEUBU",
  authDomain: "ths-monitor.firebaseapp.com",
  databaseURL: "https://ths-monitor-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "ths-monitor",
  storageBucket: "ths-monitor.firebasestorage.app",
  messagingSenderId: "777534874",
  appId: "1:777534874:web:3b824fe78183b12b794e23",
};

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getDatabase(firebaseApp);

// Đường dẫn chuyển hướng (đổi tại đây nếu bạn đổi tên file)
const LOGIN_PAGE = "DB_V2.html";
const DASHBOARD_PAGE = "index_V2.html";

/* =========================================================================
 * 1. FIREBASE AUTH — TRANG ĐĂNG NHẬP / ĐĂNG KÝ / QUÊN MẬT KHẨU (DB_V2.html)
 * ========================================================================= */
const loginBox = document.getElementById("login-box");
const registerBox = document.getElementById("register-box");
const forgotBox = document.getElementById("forgot-box");

// Chỉ chạy khối này khi đang ở trang đăng nhập (có #login-box)
if (loginBox) {
  /* Tiện ích hiển thị thông báo trên từng form */
  function showMessage(boxId, text, type) {
    const el = document.getElementById(boxId);
    if (!el) return;
    el.textContent = text;
    el.className = "auth-message show " + type;
  }

  function clearMessage(boxId) {
    const el = document.getElementById(boxId);
    if (!el) return;
    el.textContent = "";
    el.className = "auth-message";
  }

  function setLoading(btn, loading, originalHtml) {
    if (!btn) return;
    btn.disabled = loading;
    btn.dataset.originalHtml = btn.dataset.originalHtml || originalHtml || btn.innerHTML;
    btn.innerHTML = loading
      ? '<i class="ti ti-loader-2"></i> Đang xử lý...'
      : btn.dataset.originalHtml;
  }

  /* Dịch một số mã lỗi Firebase phổ biến sang tiếng Việt */
  function translateAuthError(error) {
    const code = error && error.code ? error.code : "";
    const map = {
      "auth/invalid-email": "Email không hợp lệ.",
      "auth/user-disabled": "Tài khoản đã bị vô hiệu hóa.",
      "auth/user-not-found": "Không tìm thấy tài khoản với email này.",
      "auth/wrong-password": "Mật khẩu không chính xác.",
      "auth/invalid-credential": "Email hoặc mật khẩu không chính xác.",
      "auth/email-already-in-use": "Email này đã được đăng ký.",
      "auth/weak-password": "Mật khẩu quá yếu (tối thiểu 6 ký tự).",
      "auth/missing-password": "Vui lòng nhập mật khẩu.",
      "auth/missing-email": "Vui lòng nhập email.",
      "auth/too-many-requests": "Quá nhiều yêu cầu. Vui lòng thử lại sau.",
      "auth/network-request-failed": "Lỗi kết nối mạng. Vui lòng kiểm tra lại.",
    };
    return map[code] || (error && error.message) || "Đã xảy ra lỗi. Vui lòng thử lại.";
  }

  /* Điều hướng giữa các form (login / register / forgot) */
  function showOnly(boxToShow) {
    [loginBox, registerBox, forgotBox].forEach((box) => {
      if (box === boxToShow) box.classList.remove("hidden");
      else box.classList.add("hidden");
    });
    clearMessage("login-message");
    clearMessage("register-message");
    clearMessage("forgot-message");
  }

  document.getElementById("btn-goto-register").addEventListener("click", () => showOnly(registerBox));
  document.getElementById("btn-goto-forgot").addEventListener("click", () => showOnly(forgotBox));
  document.getElementById("btn-goto-login").addEventListener("click", () => showOnly(loginBox));
  document.getElementById("btn-back-login").addEventListener("click", () => showOnly(loginBox));

  /* Hiện / ẩn mật khẩu */
  function bindToggle(toggleId, inputId) {
    const toggle = document.getElementById(toggleId);
    const input = document.getElementById(inputId);
    if (!toggle || !input) return;
    toggle.addEventListener("click", () => {
      const isHidden = input.type === "password";
      input.type = isHidden ? "text" : "password";
      toggle.className = isHidden ? "ti ti-eye-off icon-right" : "ti ti-eye icon-right";
    });
  }
  bindToggle("toggleLoginPwd", "login-pass");
  bindToggle("toggleRegPwd", "reg-pass");

  /* ── ĐĂNG NHẬP — signInWithEmailAndPassword() ── */
  const btnLogin = document.getElementById("btn-login");
  btnLogin.addEventListener("click", async () => {
    clearMessage("login-message");

    const email = document.getElementById("login-user").value.trim();
    const password = document.getElementById("login-pass").value;
    const remember = document.getElementById("login-remember").checked;

    if (!email || !password) {
      showMessage("login-message", "Vui lòng nhập đầy đủ tài khoản và mật khẩu.", "error");
      return;
    }

    setLoading(btnLogin, true, '<i class="ti ti-login"></i> Đăng nhập');

    try {
      // "Ghi nhớ đăng nhập": browserLocalPersistence giữ phiên sau khi tải lại trang/đóng tab
      await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
      await signInWithEmailAndPassword(auth, email, password);

      showMessage("login-message", "Đăng nhập thành công! Đang chuyển hướng...", "success");
      setTimeout(() => {
        window.location.href = DASHBOARD_PAGE;
      }, 800);
    } catch (error) {
      showMessage("login-message", translateAuthError(error), "error");
    } finally {
      setLoading(btnLogin, false);
    }
  });

  /* ── ĐĂNG KÝ — createUserWithEmailAndPassword() ── */
  const btnRegister = document.getElementById("btn-register");
  btnRegister.addEventListener("click", async () => {
    clearMessage("register-message");

    const email = document.getElementById("reg-email").value.trim();
    const password = document.getElementById("reg-pass").value;

    if (!email || !password) {
      showMessage("register-message", "Vui lòng nhập đầy đủ email và mật khẩu.", "error");
      return;
    }

    setLoading(btnRegister, true, '<i class="ti ti-user-check"></i> Xác Nhận Đăng Ký');

    try {
      await createUserWithEmailAndPassword(auth, email, password);
      showMessage("register-message", "Đăng ký thành công! Bạn có thể đăng nhập ngay bây giờ.", "success");
      setTimeout(() => {
        showOnly(loginBox);
        document.getElementById("login-user").value = email;
      }, 1200);
    } catch (error) {
      showMessage("register-message", translateAuthError(error), "error");
    } finally {
      setLoading(btnRegister, false);
    }
  });

  /* Tự động tạo tài khoản (sinh email + mật khẩu ngẫu nhiên rồi đăng ký thật qua Firebase) */
  const btnAutoReg = document.getElementById("btn-auto-reg");
  btnAutoReg.addEventListener("click", async () => {
    clearMessage("register-message");

    const randomStr = Math.random().toString(36).slice(2, 10);
    const autoEmail = `user_${randomStr}@example.com`;
    const autoPassword = Math.random().toString(36).slice(2, 10) + "Aa1!";

    document.getElementById("reg-email").value = autoEmail;
    document.getElementById("reg-pass").value = autoPassword;

    setLoading(btnAutoReg, true, '<i class="ti ti-wand"></i> Tự Động Tạo Tài Khoản');

    try {
      await createUserWithEmailAndPassword(auth, autoEmail, autoPassword);
      showMessage(
        "register-message",
        `Đã tạo tài khoản tự động: ${autoEmail} / ${autoPassword}. Vui lòng lưu lại thông tin này.`,
        "success"
      );
    } catch (error) {
      showMessage("register-message", translateAuthError(error), "error");
    } finally {
      setLoading(btnAutoReg, false);
    }
  });

  /* ── QUÊN MẬT KHẨU — sendPasswordResetEmail() ── */
  const btnSendCode = document.getElementById("btn-send-code");
  btnSendCode.addEventListener("click", async () => {
    clearMessage("forgot-message");

    const email = document.getElementById("forgot-email").value.trim();

    if (!email) {
      showMessage("forgot-message", "Vui lòng nhập email đã đăng ký.", "error");
      return;
    }

    setLoading(btnSendCode, true, '<i class="ti ti-send"></i> Gửi email đặt lại mật khẩu');

    try {
      await sendPasswordResetEmail(auth, email);
      showMessage(
        "forgot-message",
        "Đã gửi email đặt lại mật khẩu. Vui lòng kiểm tra hộp thư (kể cả mục Spam) và làm theo hướng dẫn trong email.",
        "success"
      );
    } catch (error) {
      showMessage("forgot-message", translateAuthError(error), "error");
    } finally {
      setLoading(btnSendCode, false);
    }
  });

  /* Khối OTP cũ giữ id theo yêu cầu nhưng không còn dùng — việc đặt lại mật khẩu
     hoàn tất hoàn toàn qua liên kết Firebase gửi trong email. */
  const btnVerifyOtp = document.getElementById("btn-verify-otp");
  if (btnVerifyOtp) {
    btnVerifyOtp.addEventListener("click", () => {
      showMessage(
        "forgot-message",
        "Hệ thống dùng email đặt lại mật khẩu chính thức của Firebase — vui lòng làm theo liên kết đã gửi trong email.",
        "info"
      );
    });
  }

  /* Nếu phiên đăng nhập đã hợp lệ sẵn (vd: vừa logout xong rồi back lại),
     có thể bật dòng dưới để tự chuyển thẳng vào Dashboard. Mặc định để tắt
     để người dùng có thể chủ động đăng nhập tài khoản khác. */
  onAuthStateChanged(auth, (user) => {
    if (user) {
      console.log("[Auth] Đã có phiên đăng nhập:", user.email);
      // window.location.href = DASHBOARD_PAGE;
    }
  });
}

/* =========================================================================
 * 2. BẢO VỆ DASHBOARD (index_V2.html) — CHỈ CHO TRUY CẬP KHI ĐÃ ĐĂNG NHẬP
 * ========================================================================= */
const sidebarEl = document.querySelector(".sidebar");
const isDashboardPage = !!sidebarEl;

if (isDashboardPage) {
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      // Chưa đăng nhập (hoặc đã hết phiên) → quay về trang Login
      window.location.href = LOGIN_PAGE;
      return;
    }
    console.log("[Auth] Dashboard mở khóa cho:", user.email);
    document.documentElement.classList.add("auth-ready");

    // Chỉ gắn các listener Realtime Database SAU KHI xác thực thành công
    initRealtimeSensorListener();
    initFirebaseHistoryListener();
  });

  /* ── ĐĂNG XUẤT — signOut() ── */
  const btnLogout = document.getElementById("btn-logout");
  if (btnLogout) {
    btnLogout.addEventListener("click", async () => {
      try {
        await signOut(auth);
      } catch (error) {
        console.error("Lỗi đăng xuất:", error);
      } finally {
        window.location.href = LOGIN_PAGE;
      }
    });
  }
}

/* =========================================================================
 * 3. FIREBASE REALTIME DATABASE — CARD REALTIME (sensors/temperature, humidity, soil)
 *    Đây là NGUỒN DUY NHẤT cho #val-temp #val-humi #val-soil.
 *    KHÔNG dùng ThingSpeak cho phần này.
 * ========================================================================= */
function initRealtimeSensorListener() {
  const valTemp = document.getElementById("val-temp");
  const valHumi = document.getElementById("val-humi");
  const valSoil = document.getElementById("val-soil");
  if (!valTemp || !valHumi || !valSoil) return;

  const sensorsRef = ref(db, "sensors");
  onValue(sensorsRef, (snapshot) => {
    const data = snapshot.val();
    if (!data) return;

    // Cập nhật ngay lập tức, không cần refresh trang
    valTemp.innerText = data.temperature ?? 0;
    valHumi.innerText = data.humidity ?? 0;
    valSoil.innerText = data.soil ?? 0;

    if (typeof checkThresholds === "function") {
      checkThresholds();
    }
  });
}

/* =========================================================================
 * 4. FIREBASE REALTIME DATABASE — BẢNG LỊCH SỬ (tuỳ chọn, không bắt buộc theo yêu cầu)
 *    Nếu dự án của bạn ghi lịch sử vào node "history" trên Firebase,
 *    bảng ở trang "Lịch sử dữ liệu" sẽ hiển thị dữ liệu này.
 * ========================================================================= */
function initFirebaseHistoryListener() {
  const tableBody = document.getElementById("history-table-body");
  if (!tableBody) return;

  const historyRef = query(ref(db, "history"), limitToLast(30));

  function renderHistory() {
    onValue(historyRef, (snapshot) => {
      tableBody.innerHTML = "";
      const data = snapshot.val();
      if (data) {
        const historyList = Object.keys(data).map((key) => ({ id: key, ...data[key] }));
        historyList.reverse();
        historyList.forEach((item) => {
          const time = item.timestamp
            ? new Date(item.timestamp).toLocaleString("vi-VN")
            : new Date().toLocaleString("vi-VN");
          tableBody.innerHTML += `<tr>
            <td>${time}</td>
            <td style="color:#e53935; font-weight:700;">${item.temperature ?? "-"}</td>
            <td style="color:#1976D2; font-weight:700;">${item.humidity ?? "-"}</td>
            <td style="color:#2E7D32; font-weight:700;">${item.soil ?? "-"}</td>
          </tr>`;
        });
      } else {
        tableBody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#718096; padding:24px;">Chưa có dữ liệu lịch sử trên Firebase</td></tr>`;
      }
    });
  }

  renderHistory();
  const btnRefreshHistory = document.getElementById("btn-refresh-history");
  if (btnRefreshHistory) {
    btnRefreshHistory.addEventListener("click", renderHistory);
  }
}

/* =========================================================================
 * 5. ĐIỀU HƯỚNG MENU TRÊN DASHBOARD (index_V2.html)
 * ========================================================================= */
const menuItems = document.querySelectorAll(".menu-item");
const pages = document.querySelectorAll(".page");

if (menuItems.length > 0) {
  menuItems.forEach((item) => {
    item.addEventListener("click", () => {
      menuItems.forEach((i) => i.classList.remove("active"));
      pages.forEach((p) => p.classList.remove("active"));
      item.classList.add("active");
      document.getElementById(item.getAttribute("data-page")).classList.add("active");
    });
  });
}

/* =========================================================================
 * 6. THINGSPEAK — CHỈ DÙNG CHO LỊCH SỬ BIỂU ĐỒ (Chart.js), KHÔNG DÙNG CHO CARD REALTIME
 *    Nhiệt độ = field1 | Độ ẩm không khí = field2 | Độ ẩm đất = field3
 * ========================================================================= */
let channelID, readKey, writeKey;

function loadThingSpeakConfig() {
  channelID = localStorage.getItem("ts_channel_id") || "9";
  readKey = localStorage.getItem("ts_read_key") || "";
  writeKey = localStorage.getItem("ts_write_key") || "";
  if (document.getElementById("ts-channel-id")) {
    document.getElementById("ts-channel-id").value = channelID;
    document.getElementById("ts-read-key").value = readKey;
    document.getElementById("ts-write-key").value = writeKey;
  }
}

if (document.getElementById("btn-save-config")) {
  document.getElementById("btn-save-config").addEventListener("click", () => {
    channelID = document.getElementById("ts-channel-id").value;
    readKey = document.getElementById("ts-read-key").value;
    writeKey = document.getElementById("ts-write-key").value;
    localStorage.setItem("ts_channel_id", channelID);
    localStorage.setItem("ts_read_key", readKey);
    localStorage.setItem("ts_write_key", writeKey);
    alert("Cấu hình ThingSpeak thành công!");
    fetchThingSpeakData();
  });
}

let iotChart;
function initChart() {
  const ctx = document.getElementById("iotChart");
  if (!ctx) return;
  iotChart = new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        { label: "Nhiệt độ DHT11 (°C)", data: [], borderColor: "#e74c3c", fill: false },
        { label: "Độ ẩm khí DHT11 (%)", data: [], borderColor: "#3498db", fill: false },
        { label: "Độ ẩm đất (%)", data: [], borderColor: "#27ae60", fill: false },
      ],
    },
    options: { responsive: true },
  });
}

// Đồng bộ biểu đồ từ ThingSpeak — chỉ vẽ Chart.js, KHÔNG đụng tới #val-temp/#val-humi/#val-soil
async function fetchThingSpeakData() {
  if (!document.getElementById("iotChart")) return;
  const url = `https://api.thingspeak.com/channels/${channelID}/feeds.json?results=15&api_key=${readKey}`;

  try {
    const response = await fetch(url);
    const data = await response.json();
    const feeds = data.feeds;

    if (feeds && feeds.length > 0) {
      // Vẽ lại Đồ thị đường (field1=nhiệt độ, field2=độ ẩm không khí, field3=độ ẩm đất)
      const labels = feeds.map((f) =>
        new Date(f.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      );
      iotChart.data.labels = labels;
      iotChart.data.datasets[0].data = feeds.map((f) => parseFloat(f.field1) || 0);
      iotChart.data.datasets[1].data = feeds.map((f) => parseFloat(f.field2) || 0);
      iotChart.data.datasets[2].data = feeds.map((f) => parseFloat(f.field3) || 0);
      iotChart.update();
    }
  } catch (error) {
    console.error("Lỗi lấy dữ liệu ThingSpeak: ", error);
  }
}

/* =========================================================================
 * 7. ĐIỀU KHIỂN ĐÈN LED (GỬI LỆNH LÊN FIELD 4 CỦA THINGSPEAK)
 * ========================================================================= */
async function sendControlCommand(value) {
  if (!writeKey) return alert("Hãy nhập Write API Key ở Trang 3!");

  const url = `https://api.thingspeak.com/update?api_key=${writeKey}&field4=${value}`;
  const statusTxt = document.getElementById("control-status");
  if (statusTxt) statusTxt.innerText = "Đang gửi lệnh...";

  try {
    const response = await fetch(url);
    const result = await response.text();
    if (statusTxt) {
      if (result !== "0") {
        statusTxt.innerText = `Thành công! Đã gửi lệnh ${value == 1 ? "BẬT" : "TẮT"} LED tới ESP32.`;
      } else {
        statusTxt.innerText = "Thất bại. Mỗi lệnh cách nhau tối thiểu 15 giây (ThingSpeak quy định).";
      }
    }
  } catch (error) {
    if (statusTxt) statusTxt.innerText = "Lỗi kết nối API Cloud.";
  }
}

if (document.getElementById("btn-ctrl-on")) {
  document.getElementById("btn-ctrl-on").addEventListener("click", () => sendControlCommand(1)); // 1 = Bật LED
  document.getElementById("btn-ctrl-off").addEventListener("click", () => sendControlCommand(0)); // 0 = Tắt LED
}

/* =========================================================================
 * 8. NGƯỠNG CẢNH BÁO NHIỆT ĐỘ & ĐỘ ẨM
 * ========================================================================= */
let tempThreshold = localStorage.getItem("temp_threshold") || 35;
let humiThreshold = localStorage.getItem("humi_threshold") || 40;

if (document.getElementById("alert-temp-threshold")) {
  document.getElementById("alert-temp-threshold").value = tempThreshold;
}
if (document.getElementById("alert-humi-threshold")) {
  document.getElementById("alert-humi-threshold").value = humiThreshold;
}

if (document.getElementById("btn-save-temp-threshold")) {
  document.getElementById("btn-save-temp-threshold").addEventListener("click", () => {
    tempThreshold = document.getElementById("alert-temp-threshold").value;
    localStorage.setItem("temp_threshold", tempThreshold);
    document.getElementById("temp-status").innerHTML = `✅ Đã lưu ngưỡng nhiệt độ: ${tempThreshold}°C`;
    setTimeout(() => {
      document.getElementById("temp-status").innerHTML = "";
    }, 2000);
  });
}

if (document.getElementById("btn-save-humi-threshold")) {
  document.getElementById("btn-save-humi-threshold").addEventListener("click", () => {
    humiThreshold = document.getElementById("alert-humi-threshold").value;
    localStorage.setItem("humi_threshold", humiThreshold);
    document.getElementById("humi-status").innerHTML = `✅ Đã lưu ngưỡng độ ẩm: ${humiThreshold}%`;
    setTimeout(() => {
      document.getElementById("humi-status").innerHTML = "";
    }, 2000);
  });
}

// Gọi mỗi khi dữ liệu Firebase realtime cập nhật (xem mục 3)
function checkThresholds() {
  const valTemp = document.getElementById("val-temp");
  const valHumi = document.getElementById("val-humi");
  if (!valTemp || !valHumi) return;

  const currentTemp = parseFloat(valTemp.innerText);
  const currentHumi = parseFloat(valHumi.innerText);

  let warningMsg = "";
  if (currentTemp > tempThreshold) {
    warningMsg += `⚠️ Nhiệt độ ${currentTemp}°C vượt ngưỡng ${tempThreshold}°C! `;
  }
  if (currentHumi < humiThreshold) {
    warningMsg += `💧 Độ ẩm ${currentHumi}% dưới ngưỡng ${humiThreshold}%! `;
  }

  let warningDiv = document.getElementById("warning-message");
  if (!warningDiv) {
    warningDiv = document.createElement("div");
    warningDiv.id = "warning-message";
    warningDiv.style.cssText =
      "position:fixed; top:20px; right:20px; background:#ff4757; color:white; padding:12px 20px; border-radius:12px; z-index:9999; box-shadow:0 4px 12px rgba(0,0,0,0.2);";
    document.body.appendChild(warningDiv);
  }

  if (warningMsg) {
    warningDiv.innerHTML = warningMsg;
    warningDiv.style.display = "block";
    setTimeout(() => {
      warningDiv.style.display = "none";
    }, 5000);
  } else {
    warningDiv.style.display = "none";
  }
}

/* =========================================================================
 * 9. KHỞI CHẠY KHI TẢI TRANG DASHBOARD (chỉ phần ThingSpeak/Chart — không phụ
 *    thuộc kết quả đăng nhập, vì biểu đồ lịch sử không phải dữ liệu nhạy cảm.
 *    Card realtime + bảng lịch sử Firebase được khởi tạo riêng trong
 *    onAuthStateChanged ở mục 2 SAU KHI xác thực thành công.)
 * ========================================================================= */
window.addEventListener("DOMContentLoaded", () => {
  if (document.getElementById("iotChart")) {
    loadThingSpeakConfig();
    initChart();
    fetchThingSpeakData();
    setInterval(fetchThingSpeakData, 15000); // 15 giây tự refresh biểu đồ
  }
});
