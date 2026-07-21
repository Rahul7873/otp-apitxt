document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const statusBadge = document.getElementById('statusBadge');
  const statusText = document.getElementById('statusText');
  const sendForm = document.getElementById('sendForm');
  const mobileInput = document.getElementById('mobileInput');
  const channelSelect = document.getElementById('channelSelect');
  const sendBtn = document.getElementById('sendBtn');
  const resendBox = document.getElementById('resendBox');
  const resendBtn = document.getElementById('resendBtn');
  const cooldownTimer = document.getElementById('cooldownTimer');

  const verifyForm = document.getElementById('verifyForm');
  const otpNotice = document.getElementById('otpNotice');
  const verifyBtn = document.getElementById('verifyBtn');
  const otpBoxes = document.querySelectorAll('.otp-box');
  const expiryTimer = document.getElementById('expiryTimer');
  const successBanner = document.getElementById('successBanner');
  const jwtOutput = document.getElementById('jwtOutput');

  const consoleOutput = document.getElementById('consoleOutput');
  const clearLogBtn = document.getElementById('clearLogBtn');
  const useDemoAccountBtn = document.getElementById('useDemoAccountBtn');

  if (useDemoAccountBtn) {
    useDemoAccountBtn.addEventListener('click', () => {
      mobileInput.value = '9999988888';
      log('Google Play Review Account selected (+91 9999988888 / OTP: 121121)', 'highlight');
    });
  }

  let activeMobile = '';
  let resendInterval = null;
  let expiryInterval = null;

  // Determine API Base URL for local desktop, phone network IP, or file:// protocol
  const hostname = window.location.hostname || 'localhost';
  const API_BASE = (window.location.protocol === 'file:' || (window.location.port && window.location.port !== '3000'))
    ? `http://${hostname}:3000`
    : '';

  // Logging Helper
  function log(message, type = 'info') {
    const line = document.createElement('div');
    line.className = `log-line ${type}`;
    const timestamp = new Date().toLocaleTimeString();
    line.textContent = `[${timestamp}] ${message}`;
    consoleOutput.appendChild(line);
    consoleOutput.scrollTop = consoleOutput.scrollHeight;
  }

  clearLogBtn.addEventListener('click', () => {
    consoleOutput.innerHTML = '';
    log('Console cleared.', 'info');
  });

  // Safe HTTP JSON Fetch Helper
  async function safeFetchJson(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`;
    let res;
    try {
      res = await fetch(url, options);
    } catch (err) {
      throw new Error(`Cannot connect to server at ${url}. Please verify 'node server.js' is running.`);
    }

    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : {};
    } catch (e) {
      throw new Error(`Invalid server response (HTTP ${res.status}): ${text ? text.substring(0, 80) : 'Empty response'}. Make sure backend server is running.`);
    }

    if (!res.ok) {
      throw new Error(json.message || `HTTP ${res.status} Error`);
    }

    return json;
  }

  // Check Backend Health
  async function checkHealth() {
    try {
      const data = await safeFetchJson('/api/health');
      if (data.status === 'UP') {
        statusBadge.className = 'status-badge online';
        statusText.textContent = data.mockMode ? 'Online (APITxT Mock Mode)' : 'Online (APITxT Live)';
        log(`Backend online at ${API_BASE || 'localhost:3000'}. Mock Mode: ${data.mockMode}`, 'highlight');
      } else {
        throw new Error('Health check failed');
      }
    } catch (err) {
      statusBadge.className = 'status-badge checking';
      statusText.textContent = 'Backend Offline / Error';
      log(`[Offline Warning] ${err.message}`, 'error');
    }
  }
  checkHealth();

  // Handle Send OTP
  sendForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const rawMobile = mobileInput.value.trim();
    const channel = channelSelect.value;
    const fullMobile = '91' + rawMobile; // standard India prefix for demo

    if (!rawMobile || rawMobile.length !== 10) {
      log('Please enter a valid 10-digit mobile number.', 'error');
      return;
    }

    sendBtn.disabled = true;
    sendBtn.innerHTML = '<span>Sending...</span>';
    log(`Requesting OTP for +${fullMobile} via ${channel}...`, 'info');

    try {
      const result = await safeFetchJson('/api/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: fullMobile, channel })
      });

      activeMobile = fullMobile;
      log(`Response: ${result.message}`, 'success');

      if (result.data && result.data.mock && result.data.mockOtp) {
        log(`[DEV ONLY] APITxT Mock Gateway OTP: ${result.data.mockOtp}`, 'highlight');
        // Auto-fill OTP in mock mode for instant convenience
        fillOtpBoxes(result.data.mockOtp);
      }

      // Enable Verify Form
      verifyForm.classList.remove('disabled-form');
      otpNotice.classList.add('hidden');
      verifyBtn.disabled = false;
      successBanner.classList.add('hidden');

      // Start Resend Cooldown Timer
      startResendCooldown(result.data ? result.data.resendCooldownSeconds || 60 : 60);

      // Start Expiry Timer
      startExpiryTimer(result.data ? result.data.expiresInSeconds || 300 : 300);

      otpBoxes[0].focus();
    } catch (err) {
      log(`Error sending OTP: ${err.message}`, 'error');
    } finally {
      sendBtn.disabled = false;
      sendBtn.innerHTML = '<span>Send OTP Code</span><span class="icon">➔</span>';
    }
  });

  // Auto focus & navigation for OTP 6-box input
  otpBoxes.forEach((box, index) => {
    box.addEventListener('input', (e) => {
      const val = e.target.value;
      if (val.length === 1 && index < otpBoxes.length - 1) {
        otpBoxes[index + 1].focus();
      }
    });

    box.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !box.value && index > 0) {
        otpBoxes[index - 1].focus();
      }
    });

    box.addEventListener('paste', (e) => {
      e.preventDefault();
      const pasted = (e.clipboardData || window.clipboardData).getData('text').trim();
      if (/^\d{6}$/.test(pasted)) {
        fillOtpBoxes(pasted);
        otpBoxes[5].focus();
      }
    });
  });

  function fillOtpBoxes(code) {
    const digits = code.split('');
    otpBoxes.forEach((box, idx) => {
      if (digits[idx]) box.value = digits[idx];
    });
  }

  function getEnteredOtp() {
    return Array.from(otpBoxes).map(b => b.value).join('');
  }

  // Handle Verify OTP
  verifyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const otp = getEnteredOtp();

    if (otp.length !== 6) {
      log('Please enter full 6-digit OTP code.', 'error');
      return;
    }

    verifyBtn.disabled = true;
    verifyBtn.innerHTML = '<span>Verifying...</span>';
    log(`Verifying OTP code "${otp}" for +${activeMobile}...`, 'info');

    try {
      const result = await safeFetchJson('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: activeMobile, otp })
      });

      log(`Success! ${result.message}`, 'success');
      log(`JWT Bearer Token issued for mobile +${result.data.mobile}`, 'highlight');

      // Display Success Banner & Token
      successBanner.classList.remove('hidden');
      jwtOutput.value = result.data.token;

      // Stop Expiry Timer
      clearInterval(expiryInterval);
      expiryTimer.textContent = 'VERIFIED';

      verifyForm.classList.add('disabled-form');
    } catch (err) {
      log(`Verification Failed: ${err.message}`, 'error');
    } finally {
      verifyBtn.disabled = false;
      verifyBtn.innerHTML = '<span>Verify & Authenticate</span><span class="icon">✓</span>';
    }
  });

  // Handle Resend Click
  resendBtn.addEventListener('click', () => {
    if (resendBtn.disabled) return;
    sendForm.dispatchEvent(new Event('submit'));
  });

  // Timers
  function startResendCooldown(seconds) {
    resendBox.classList.remove('hidden');
    resendBtn.disabled = true;
    let remaining = seconds;
    cooldownTimer.textContent = remaining;

    clearInterval(resendInterval);
    resendInterval = setInterval(() => {
      remaining--;
      cooldownTimer.textContent = remaining;
      if (remaining <= 0) {
        clearInterval(resendInterval);
        resendBtn.disabled = false;
        resendBtn.textContent = 'Resend OTP Now';
      }
    }, 1000);
  }

  function startExpiryTimer(seconds) {
    let remaining = seconds;
    clearInterval(expiryInterval);

    function updateDisplay() {
      const mins = Math.floor(remaining / 60).toString().padStart(2, '0');
      const secs = (remaining % 60).toString().padStart(2, '0');
      expiryTimer.textContent = `${mins}:${secs}`;
    }
    updateDisplay();

    expiryInterval = setInterval(() => {
      remaining--;
      if (remaining < 0) {
        clearInterval(expiryInterval);
        expiryTimer.textContent = 'EXPIRED';
        verifyForm.classList.add('disabled-form');
        log('OTP code has expired. Please request a new OTP.', 'error');
      } else {
        updateDisplay();
      }
    }, 1000);
  }
});

