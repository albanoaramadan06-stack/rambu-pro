export interface InjectIntlOptions {
  appName: string;
  slug?: string;
  accentColor: string;
  accentBtnText: string;
}

function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function stripExistingIntlBlock(html: string): string {
  return html
    .replace(/<style\s+data-rambu-intl="true"[^>]*>[\s\S]*?<\/style>\s*/gi, '')
    .replace(/<script\s+data-rambu-intl="true"[^>]*>[\s\S]*?<\/script>\s*/gi, '');
}

/**
 * Injects consumer-safe international runtime hooks (window.RAMBU_INTL):
 * - SIM Phone OTP verification (via server Twilio Verify API)
 * - Visa / Card Checkout (Stripe Checkout or Flutterwave Hosted Payments — zero raw card entry)
 * - National ID & Passport scan with on-device OCR (wipes image memory immediately)
 * - Camera Face Detection (permission requested only on tap, stops camera immediately)
 * - Privacy-safe visitor analytics ping (country/city resolved server-side)
 * Strictly NO admin dashboards, NO verification results viewer, NO secret keys, NO auto prompts.
 */
export function injectIntlSecurityRuntime(
  rawHtml: string,
  options: InjectIntlOptions
): string {
  const cleaned = stripExistingIntlBlock(String(rawHtml ?? '').trim());
  if (!cleaned) return cleaned;

  const appSlug =
    (options.slug || options.appName || 'app')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .slice(0, 48) || 'app';

  const styleBlock = `<style data-rambu-intl="true">
  .rintl-bg {
    position: fixed;
    inset: 0;
    z-index: 100000;
    background: rgba(4, 4, 9, 0.8);
    display: none;
    align-items: flex-end;
    justify-content: center;
    padding: 12px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  .rintl-bg.open { display: flex; }
  @media (min-width: 640px) { .rintl-bg { align-items: center; padding: 20px; } }
  .rintl-bg, .rintl-bg * { box-sizing: border-box; }
  .rintl-card {
    width: 100%;
    max-width: 440px;
    max-height: 90vh;
    overflow-y: auto;
    background: #0F0F16;
    border: 1px solid #262634;
    border-radius: 20px;
    color: #F4F3F8;
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    box-shadow: 0 24px 70px rgba(0, 0, 0, 0.72);
  }
  .rintl-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
  .rintl-title { font-size: 16px; font-weight: 800; }
  .rintl-sub { font-size: 12.5px; color: #A6A3B8; line-height: 1.45; margin-top: 2px; }
  .rintl-close {
    width: 32px; height: 32px; border-radius: 10px;
    border: 1px solid #2E2E40; background: #1A1A26; color: #F4F3F8;
    font-size: 19px; line-height: 1; cursor: pointer; flex-shrink: 0;
  }
  .rintl-input, .rintl-select, .rintl-textarea {
    width: 100%; min-width: 0; min-height: 40px; padding: 8px 11px;
    border-radius: 10px; border: 1px solid #2E2E40; background: #171722;
    color: #F4F3F8; font-size: 13.5px; font-family: inherit;
  }
  .rintl-textarea { min-height: 76px; resize: vertical; }
  .rintl-btn {
    min-height: 40px; padding: 0 14px; border-radius: 10px;
    border: 1px solid #2E2E40; background: #1A1A26; color: #F4F3F8;
    font-size: 13px; font-weight: 700; cursor: pointer;
  }
  .rintl-btn-pri {
    background: ${options.accentColor}; border-color: ${options.accentColor}; color: ${options.accentBtnText};
  }
  .rintl-row { display: flex; gap: 8px; flex-wrap: wrap; }
  .rintl-row > .rintl-btn { flex: 1; }
  .rintl-note {
    background: rgba(16, 185, 129, 0.12); border: 1px solid rgba(16, 185, 129, 0.35);
    color: #6EE7B7; border-radius: 10px; padding: 9px 11px; font-size: 12.5px; line-height: 1.45;
  }
  .rintl-warn {
    background: rgba(245, 158, 11, 0.14); border: 1px solid rgba(245, 158, 11, 0.4);
    color: #FCD34D; border-radius: 10px; padding: 9px 11px; font-size: 12.5px; line-height: 1.45;
  }
  .rintl-video-wrap {
    position: relative; width: 100%; aspect-ratio: 4 / 3;
    border-radius: 12px; overflow: hidden; background: #09090D; border: 1px solid #262634;
  }
  .rintl-video { width: 100%; height: 100%; object-fit: cover; display: block; }
  .rintl-safe { font-size: 11.5px; color: #78748C; line-height: 1.4; }
</style>`;

  const scriptBlock = `<script data-rambu-intl="true">
(function () {
  var APP_SLUG = ${safeJson(appSlug)};
  var SESS_KEY = 'rambu_intl_sess_' + APP_SLUG;
  var modalEl = null;
  var activeStream = null;

  function getSessionId() {
    try {
      var existing = sessionStorage.getItem(SESS_KEY);
      if (existing) return existing;
      var next = 's_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      sessionStorage.setItem(SESS_KEY, next);
      return next;
    } catch (_) {
      return 's_' + Math.random().toString(36).slice(2, 10);
    }
  }

  function stopCamera() {
    if (activeStream) {
      try {
        activeStream.getTracks().forEach(function (t) { try { t.stop(); } catch (_) {} });
      } catch (_) {}
      activeStream = null;
    }
  }

  function closeModal() {
    stopCamera();
    if (modalEl) {
      modalEl.classList.remove('open');
      modalEl.textContent = '';
    }
  }

  function openSheet(title, subtitle) {
    if (!document.body) return null;
    if (!modalEl) {
      modalEl = document.createElement('div');
      modalEl.className = 'rintl-bg';
      modalEl.setAttribute('role', 'dialog');
      modalEl.setAttribute('aria-modal', 'true');
      modalEl.addEventListener('click', function (e) {
        if (e.target === modalEl) closeModal();
      });
      document.body.appendChild(modalEl);
    }
    stopCamera();
    modalEl.textContent = '';
    var card = document.createElement('div');
    card.className = 'rintl-card';
    var head = document.createElement('div');
    head.className = 'rintl-head';
    var left = document.createElement('div');
    var ttl = document.createElement('div');
    ttl.className = 'rintl-title';
    ttl.textContent = title;
    var sub = document.createElement('div');
    sub.className = 'rintl-sub';
    sub.textContent = subtitle;
    left.appendChild(ttl);
    left.appendChild(sub);
    var xBtn = document.createElement('button');
    xBtn.type = 'button';
    xBtn.className = 'rintl-close';
    xBtn.setAttribute('aria-label', 'Close');
    xBtn.textContent = '×';
    xBtn.addEventListener('click', closeModal);
    head.appendChild(left);
    head.appendChild(xBtn);
    card.appendChild(head);
    modalEl.appendChild(card);
    modalEl.classList.add('open');
    return card;
  }

  function setBanner(el, kind, msg) {
    el.className = kind === 'ok' ? 'rintl-note' : 'rintl-warn';
    el.textContent = msg;
    el.style.display = 'block';
  }

  async function getAuthHeaders() {
    var headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    try {
      if (window.RAMBU_FIREBASE && typeof window.RAMBU_FIREBASE.getIdToken === 'function') {
        var tok = await window.RAMBU_FIREBASE.getIdToken();
        if (tok) headers.Authorization = 'Bearer ' + tok;
      }
    } catch (_) {}
    return headers;
  }

  function maskDoc(raw) {
    var clean = String(raw || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (clean.length < 4) return '****';
    return '****' + clean.slice(-4);
  }

  function parseMrzText(rawText) {
    var txt = String(rawText || '').trim();
    if (!txt) return null;
    var lines = txt.split(/\\r?\\n/).map(function (l) {
      return l.trim().toUpperCase().replace(/\\s+/g, '');
    }).filter(Boolean);
    for (var i = 0; i < lines.length - 1; i++) {
      var l1 = lines[i];
      var l2 = lines[i + 1];
      if (/^P<[A-Z]{3}/.test(l1) && l1.length >= 30 && l2.length >= 30) {
        var rawNum = l2.slice(0, 9).replace(/</g, '');
        var exp = l2.slice(21, 27);
        var expFmt = /^\\d{6}$/.test(exp) ? ((Number(exp.slice(0, 2)) >= 70 ? 1900 : 2000) + Number(exp.slice(0, 2))) + '-' + exp.slice(2, 4) + '-' + exp.slice(4, 6) : '';
        return {
          type: 'passport_ocr',
          countryCode: l1.slice(2, 5).replace(/</g, '') || 'UNK',
          maskedValue: maskDoc(rawNum),
          fullName: l1.slice(5).replace(/<+/g, ' ').trim().slice(0, 60),
          expiryDate: expFmt
        };
      }
    }
    var docM = txt.match(/\\b(?:ID|DOC|PASSPORT|NO|NUMBER)[:\\s#-]*([A-Z0-9]{5,20})\\b/i);
    var nameM = txt.match(/\\b(?:NAME|SURNAME|FULL\\s*NAME)[:\\s]+([A-Za-z][A-Za-z\\s'-]{2,50})/i);
    if (!docM && !nameM) return null;
    return {
      type: /\\bPASSPORT\\b/i.test(txt) ? 'passport_ocr' : 'id_ocr',
      countryCode: 'UNK',
      maskedValue: docM ? maskDoc(docM[1]) : '****',
      fullName: nameM ? nameM[1].trim().slice(0, 60) : '',
      expiryDate: ''
    };
  }

  async function submitVerificationMeta(payload) {
    var headers = await getAuthHeaders();
    var res = await fetch('/api/intl/verifications', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({
        appSlug: APP_SLUG,
        type: payload.type,
        maskedValue: payload.maskedValue || '****',
        country: payload.countryCode || 'UNK',
        confidence: typeof payload.confidence === 'number' ? payload.confidence : 0,
        summary: payload.summary || {}
      })
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) return { ok: false, error: data.error || ('HTTP ' + res.status) };
    return { ok: true, id: data.id, status: 'pending' };
  }

  function sendAnalyticsPing() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    if (!/^\\/p\\/[a-z0-9-]+/i.test(location.pathname || '')) return;
    try {
      fetch('/api/intl/analytics/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appSlug: APP_SLUG,
          sessionId: getSessionId(),
          path: (location.pathname || '/').slice(0, 120)
        }),
        keepalive: true
      }).catch(function () {});
    } catch (_) {}
  }

  function verifyPhoneOtp() {
    var card = openSheet(
      'SIM Phone Verification',
      'Verify your mobile number with a one-time SMS code.'
    );
    if (!card) return;
    var phoneIn = document.createElement('input');
    phoneIn.className = 'rintl-input';
    phoneIn.placeholder = '+211912345678 (international format)';
    phoneIn.type = 'tel';
    var codeIn = document.createElement('input');
    codeIn.className = 'rintl-input';
    codeIn.placeholder = 'Enter 6-digit SMS OTP code';
    codeIn.inputMode = 'numeric';
    codeIn.style.display = 'none';
    var banner = document.createElement('div');
    banner.style.display = 'none';
    var row = document.createElement('div');
    row.className = 'rintl-row';
    var sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.className = 'rintl-btn rintl-btn-pri';
    sendBtn.textContent = 'Send SMS Code';
    var verifyBtn = document.createElement('button');
    verifyBtn.type = 'button';
    verifyBtn.className = 'rintl-btn rintl-btn-pri';
    verifyBtn.textContent = 'Verify Code';
    verifyBtn.style.display = 'none';

    sendBtn.addEventListener('click', async function () {
      sendBtn.disabled = true;
      try {
        var headers = await getAuthHeaders();
        var res = await fetch('/api/intl/otp/send', {
          method: 'POST',
          headers: headers,
          body: JSON.stringify({ phone: phoneIn.value.trim(), appSlug: APP_SLUG })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) {
          setBanner(banner, 'warn', data.error || 'SMS verification is not configured yet.');
        } else {
          codeIn.style.display = 'block';
          verifyBtn.style.display = 'inline-block';
          sendBtn.textContent = 'Resend Code';
          setBanner(banner, 'ok', 'OTP sent to ' + (data.maskedPhone || 'your phone') + '. Enter the code to verify.');
        }
      } catch (_) {
        setBanner(banner, 'warn', 'Could not reach SMS verification service.');
      } finally {
        sendBtn.disabled = false;
      }
    });

    verifyBtn.addEventListener('click', async function () {
      verifyBtn.disabled = true;
      try {
        var headers = await getAuthHeaders();
        var res = await fetch('/api/intl/otp/verify', {
          method: 'POST',
          headers: headers,
          body: JSON.stringify({ phone: phoneIn.value.trim(), code: codeIn.value.trim(), appSlug: APP_SLUG })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok || !data.verified) {
          setBanner(banner, 'warn', data.error || 'Invalid or expired code.');
        } else {
          setBanner(banner, 'ok', 'Phone verified and submitted for review.');
          try { window.dispatchEvent(new CustomEvent('rambu:intl:otp', { detail: { verified: true, maskedPhone: data.maskedPhone } })); } catch (_) {}
        }
      } catch (_) {
        setBanner(banner, 'warn', 'Verification check failed.');
      } finally {
        verifyBtn.disabled = false;
      }
    });

    row.appendChild(sendBtn);
    row.appendChild(verifyBtn);
    var safeNote = document.createElement('div');
    safeNote.className = 'rintl-safe';
    safeNote.textContent = 'Only your masked phone status is saved. OTP codes are never logged.';
    card.appendChild(phoneIn);
    card.appendChild(codeIn);
    card.appendChild(banner);
    card.appendChild(row);
    card.appendChild(safeNote);
  }

  function payWithCard(opts) {
    var cfg = opts || {};
    var card = openSheet(
      'International Card Payment',
      'Secure Visa/Mastercard checkout hosted by Stripe or Flutterwave.'
    );
    if (!card) return;
    var amtIn = document.createElement('input');
    amtIn.className = 'rintl-input';
    amtIn.type = 'number';
    amtIn.min = '1';
    amtIn.step = '0.01';
    amtIn.value = String(cfg.amount || 9);
    amtIn.placeholder = 'Amount';
    var curSel = document.createElement('select');
    curSel.className = 'rintl-select';
    ['USD', 'EUR', 'GBP', 'KES', 'NGN', 'UGX', 'ZAR', 'GHS', 'SSP'].forEach(function (c) {
      var o = document.createElement('option');
      o.value = c;
      o.textContent = c;
      if ((cfg.currency || 'USD').toUpperCase() === c) o.selected = true;
      curSel.appendChild(o);
    });
    var provSel = document.createElement('select');
    provSel.className = 'rintl-select';
    [['stripe', 'Stripe (Visa / Mastercard)'], ['flutterwave', 'Flutterwave (Cards / Africa)']].forEach(function (p) {
      var o = document.createElement('option');
      o.value = p[0];
      o.textContent = p[1];
      if ((cfg.provider || 'stripe') === p[0]) o.selected = true;
      provSel.appendChild(o);
    });
    var banner = document.createElement('div');
    banner.style.display = 'none';
    var goBtn = document.createElement('button');
    goBtn.type = 'button';
    goBtn.className = 'rintl-btn rintl-btn-pri';
    goBtn.textContent = 'Continue to Secure Checkout';

    goBtn.addEventListener('click', async function () {
      goBtn.disabled = true;
      try {
        var headers = await getAuthHeaders();
        var res = await fetch('/api/intl/payments/checkout', {
          method: 'POST',
          headers: headers,
          body: JSON.stringify({
            provider: provSel.value,
            amount: Number(amtIn.value),
            currency: curSel.value,
            description: String(cfg.description || (APP_SLUG + ' payment')).slice(0, 120),
            appSlug: APP_SLUG
          })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok || !data.checkoutUrl) {
          setBanner(banner, 'warn', data.error || 'Card checkout provider is not configured on the server yet.');
        } else {
          setBanner(banner, 'ok', 'Opening secure hosted checkout...');
          window.location.assign(data.checkoutUrl);
        }
      } catch (_) {
        setBanner(banner, 'warn', 'Could not start secure checkout.');
      } finally {
        goBtn.disabled = false;
      }
    });

    var safeNote = document.createElement('div');
    safeNote.className = 'rintl-safe';
    safeNote.textContent = 'Card numbers and CVVs are never entered or stored in this app. You pay directly on Stripe or Flutterwave.';
    card.appendChild(amtIn);
    card.appendChild(curSel);
    card.appendChild(provSel);
    card.appendChild(banner);
    card.appendChild(goBtn);
    card.appendChild(safeNote);
  }

  function scanDocument() {
    var card = openSheet(
      'National ID / Passport Scan',
      'Processed on your device only. Images are immediately wiped and never stored.'
    );
    if (!card) return;
    var typeSel = document.createElement('select');
    typeSel.className = 'rintl-select';
    [['passport_ocr', 'Passport (MRZ / Photo page)'], ['id_ocr', 'National ID Card']].forEach(function (p) {
      var o = document.createElement('option');
      o.value = p[0];
      o.textContent = p[1];
      typeSel.appendChild(o);
    });
    var fileIn = document.createElement('input');
    fileIn.type = 'file';
    fileIn.accept = 'image/*';
    fileIn.setAttribute('capture', 'environment');
    fileIn.className = 'rintl-input';
    var mrzIn = document.createElement('textarea');
    mrzIn.className = 'rintl-textarea';
    mrzIn.placeholder = 'Detected OCR/MRZ text appears here (or paste 2-line passport MRZ)...';
    var banner = document.createElement('div');
    banner.style.display = 'none';

    fileIn.addEventListener('change', async function () {
      var file = fileIn.files && fileIn.files[0];
      if (!file) return;
      setBanner(banner, 'ok', 'Reading document locally in memory...');
      var bmp = null;
      var canvas = document.createElement('canvas');
      try {
        bmp = await createImageBitmap(file);
        canvas.width = Math.min(1280, bmp.width);
        canvas.height = Math.round((bmp.height / bmp.width) * canvas.width);
        var ctx = canvas.getContext('2d');
        ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
        var extracted = '';
        if ('TextDetector' in window) {
          var td = new window.TextDetector();
          var boxes = await td.detect(canvas);
          extracted = (boxes || []).map(function (b) { return b.rawValue || ''; }).join('\\n');
        }
        // Immediately wipe image pixels from RAM
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.width = 0;
        canvas.height = 0;
        if (bmp && typeof bmp.close === 'function') bmp.close();
        fileIn.value = '';
        if (extracted.trim()) {
          mrzIn.value = extracted.trim().slice(0, 600);
          setBanner(banner, 'ok', 'Text read on-device and image wiped from memory. Review & submit.');
        } else {
          setBanner(banner, 'warn', 'On-device OCR needs Chrome TextDetector support. Paste MRZ text below; image was wiped.');
        }
      } catch (_) {
        canvas.width = 0;
        canvas.height = 0;
        fileIn.value = '';
        setBanner(banner, 'warn', 'Could not read image locally. You can enter MRZ lines below.');
      }
    });

    var subBtn = document.createElement('button');
    subBtn.type = 'button';
    subBtn.className = 'rintl-btn rintl-btn-pri';
    subBtn.textContent = 'Submit Masked Info for Review';
    subBtn.addEventListener('click', async function () {
      var parsed = parseMrzText(mrzIn.value);
      if (!parsed) {
        setBanner(banner, 'warn', 'No valid ID/Passport fields detected yet.');
        return;
      }
      subBtn.disabled = true;
      var r = await submitVerificationMeta({
        type: typeSel.value || parsed.type,
        maskedValue: parsed.maskedValue,
        countryCode: parsed.countryCode,
        confidence: parsed.expiryDate ? 0.9 : 0.72,
        summary: {
          docType: parsed.type,
          country: parsed.countryCode,
          expiryDate: parsed.expiryDate
        }
      });
      subBtn.disabled = false;
      if (r.ok) {
        mrzIn.value = '';
        setBanner(banner, 'ok', 'Submitted securely for Super Admin review. No image was stored.');
      } else {
        setBanner(banner, 'warn', r.error || 'Submission failed.');
      }
    });

    var safeNote = document.createElement('div');
    safeNote.className = 'rintl-safe';
    safeNote.textContent = 'Only masked metadata is submitted. Only the authorized Super Admin can review results.';
    card.appendChild(typeSel);
    card.appendChild(fileIn);
    card.appendChild(mrzIn);
    card.appendChild(banner);
    card.appendChild(subBtn);
    card.appendChild(safeNote);
  }

  function detectFace() {
    var card = openSheet(
      'Camera Face Check',
      'Camera opens only after you tap Start. No photo or video is ever stored.'
    );
    if (!card) return;
    var wrap = document.createElement('div');
    wrap.className = 'rintl-video-wrap';
    var vid = document.createElement('video');
    vid.className = 'rintl-video';
    vid.autoplay = true;
    vid.muted = true;
    vid.playsInline = true;
    wrap.appendChild(vid);
    var banner = document.createElement('div');
    banner.style.display = 'none';
    var row = document.createElement('div');
    row.className = 'rintl-row';
    var startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'rintl-btn rintl-btn-pri';
    startBtn.textContent = 'Start Camera';
    var checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'rintl-btn';
    checkBtn.textContent = 'Run Face Check';
    checkBtn.disabled = true;

    startBtn.addEventListener('click', async function () {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setBanner(banner, 'warn', 'Camera is not available on this device.');
        return;
      }
      try {
        activeStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        vid.srcObject = activeStream;
        checkBtn.disabled = false;
        setBanner(banner, 'ok', 'Camera ready. Tap "Run Face Check".');
      } catch (_) {
        setBanner(banner, 'warn', 'Camera permission denied. You can continue using the app normally.');
      }
    });

    checkBtn.addEventListener('click', async function () {
      if (!activeStream || !vid.videoWidth) {
        setBanner(banner, 'warn', 'Start the camera first.');
        return;
      }
      checkBtn.disabled = true;
      var count = 0;
      var mode = 'native';
      var c = document.createElement('canvas');
      c.width = Math.min(640, vid.videoWidth);
      c.height = Math.round((vid.videoHeight / vid.videoWidth) * c.width);
      var ctx = c.getContext('2d');
      ctx.drawImage(vid, 0, 0, c.width, c.height);
      try {
        if ('FaceDetector' in window) {
          var fd = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
          var faces = await fd.detect(c);
          count = Array.isArray(faces) ? faces.length : 0;
        } else {
          mode = 'manual_camera_frame';
          count = -1; // Honest signal that browser lacks native FaceDetector API
        }
      } catch (_) {
        mode = 'unavailable';
        count = -1;
      }
      if (ctx) ctx.clearRect(0, 0, c.width, c.height);
      c.width = 0;
      c.height = 0;
      stopCamera();

      var res = await submitVerificationMeta({
        type: 'face_detection',
        maskedValue: count >= 0 ? ('faces:' + count) : 'unsupported_browser',
        confidence: count === 1 ? 0.92 : 0.4,
        summary: { faceCount: count, mode: mode }
      });
      if (count === 1 && res.ok) {
        setBanner(banner, 'ok', '1 face detected and submitted for Super Admin review. Camera stopped.');
      } else if (count === 0) {
        setBanner(banner, 'warn', 'No face detected in frame. Camera stopped — try again in good light.');
      } else if (res.ok) {
        setBanner(banner, 'ok', 'Check recorded for manual Super Admin review (this browser lacks native FaceDetector). Camera stopped.');
      } else {
        setBanner(banner, 'warn', res.error || 'Could not submit check.');
      }
    });

    row.appendChild(startBtn);
    row.appendChild(checkBtn);
    var safeNote = document.createElement('div');
    safeNote.className = 'rintl-safe';
    safeNote.textContent = 'Camera closes immediately after check. Results are private to Super Admin.';
    card.appendChild(wrap);
    card.appendChild(banner);
    card.appendChild(row);
    card.appendChild(safeNote);
  }

  window.RAMBU_INTL = {
    ready: true,
    verifyPhoneOtp: verifyPhoneOtp,
    payWithCard: payWithCard,
    scanDocument: scanDocument,
    detectFace: detectFace,
    close: closeModal
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', sendAnalyticsPing, { once: true });
  } else {
    sendAnalyticsPing();
  }
})();
</script>`;

  let html = cleaned;
  if (/<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, `${styleBlock}\n</head>`);
  } else {
    html = `${styleBlock}\n${html}`;
  }
  if (/<\/body>/i.test(html)) {
    html = html.replace(/<\/body>/i, `${scriptBlock}\n</body>`);
  } else {
    html = `${html}\n${scriptBlock}`;
  }
  return html;
}
