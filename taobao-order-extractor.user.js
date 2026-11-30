// ==UserScript==
// @name         淘宝订单提取器
// @name:en      Taobao Order Extractor
// @namespace    https://github.com/sfdye/taobao-order-extractor
// @version      1.9.5
// @description  提取最近淘宝订单信息（支持自定义时间范围：1周/2周/1月，可选包含未送达订单），格式化为TSV方便粘贴到腾讯文档/Excel
// @description:en  Extract recent Taobao orders (customizable range: 1wk/2wk/1mo, optional include undelivered) as TSV for spreadsheet paste
// @author       sfdye
// @license      MIT
// @match        *://buyertrade.taobao.com/trade/itemlist/*
// @match        *://trade.taobao.com/trade/itemlist/*
// @match        *://buyertrade.taobao.com/trade/itemlist/list_bought_items.htm*
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @connect      h5api.m.taobao.com
// ==/UserScript==

(function () {
  'use strict';

  const RANGE_OPTIONS = [
    { days: 7,  label: '最近 1 周', btnText: '📋 提取本周订单' },
    { days: 14, label: '最近 2 周', btnText: '📋 提取近2周订单' },
    { days: 30, label: '最近 1 月', btnText: '📋 提取近1月订单' },
  ];
  let daysToLookBack = (typeof GM_getValue === 'function') ? GM_getValue('daysToLookBack', 7) : 7;
  let includeUndelivered = (typeof GM_getValue === 'function') ? GM_getValue('includeUndelivered', false) : false;

  // Only track packages shipped to our own address; the recipient name carries
  // this marker (e.g. "liuyang 168"). Orders addressed elsewhere (gifts,
  // consolidation warehouses) are skipped. Per-install; override via GM_setValue.
  const RECIPIENT_MARKER = (typeof GM_getValue === 'function') ? GM_getValue('recipientMarker', '168') : '168';

  function formatLocalDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function simplifyItemName(name) {
    let s = name;
    s = s.replace(/[【\[（(][^】\]）)]*[】\]）)]\s*/g, '');
    s = s.replace(/正品|包邮|优惠价|新款|爆款|热卖|特价|促销/g, '');
    s = s.trim();
    if (s.length <= 20) return s;
    const spaceIdx = s.indexOf(' ', 10);
    if (spaceIdx > 0 && spaceIdx <= 20) return s.substring(0, spaceIdx);
    return s.substring(0, 20);
  }

  function getCutoffStr() {
    const now = new Date();
    return formatLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysToLookBack));
  }

  function isNewVersion() {
    return document.querySelectorAll('[id^="shopOrderContainer_"]').length > 0;
  }

  function createButton() {
    const container = document.createElement('div');
    container.id = 'taobao-order-extractor-btn';
    Object.assign(container.style, {
      position: 'fixed',
      bottom: '80px',
      right: '30px',
      zIndex: '99999',
      display: 'flex',
      borderRadius: '8px',
      overflow: 'visible',
      boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
      userSelect: 'none',
    });

    const chevron = document.createElement('div');
    chevron.innerHTML = '▼';
    Object.assign(chevron.style, {
      padding: '12px 10px',
      background: '#e04800',
      color: '#fff',
      cursor: 'pointer',
      fontSize: '10px',
      display: 'flex',
      alignItems: 'center',
      borderRadius: '0 8px 8px 0',
      borderLeft: '1px solid rgba(255,255,255,0.3)',
    });

    const currentOption = RANGE_OPTIONS.find(o => o.days === daysToLookBack) || RANGE_OPTIONS[0];
    const mainBtn = document.createElement('div');
    mainBtn.id = 'taobao-order-extractor-main';
    mainBtn.innerHTML = currentOption.btnText;
    Object.assign(mainBtn.style, {
      padding: '12px 20px',
      background: '#ff5000',
      color: '#fff',
      cursor: 'pointer',
      fontSize: '14px',
      fontWeight: 'bold',
      borderRadius: '8px 0 0 8px',
    });

    const dropdown = document.createElement('div');
    Object.assign(dropdown.style, {
      position: 'absolute',
      bottom: '100%',
      right: '0',
      marginBottom: '4px',
      background: '#fff',
      borderRadius: '6px',
      boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
      overflow: 'hidden',
      display: 'none',
      minWidth: '120px',
      zIndex: '999999',
    });

    function renderDropdown() {
      dropdown.innerHTML = '';
      for (const option of RANGE_OPTIONS) {
        const item = document.createElement('div');
        item.textContent = option.label;
        Object.assign(item.style, {
          padding: '10px 16px',
          cursor: 'pointer',
          fontSize: '13px',
          color: option.days === daysToLookBack ? '#ff5000' : '#333',
          fontWeight: option.days === daysToLookBack ? 'bold' : 'normal',
          background: option.days === daysToLookBack ? '#fff5f0' : '#fff',
          whiteSpace: 'nowrap',
        });
        item.addEventListener('mouseenter', () => { item.style.background = '#fff5f0'; });
        item.addEventListener('mouseleave', () => {
          item.style.background = option.days === daysToLookBack ? '#fff5f0' : '#fff';
        });
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          daysToLookBack = option.days;
          if (typeof GM_setValue === 'function') GM_setValue('daysToLookBack', option.days);
          mainBtn.innerHTML = option.btnText;
          dropdown.style.display = 'none';
          renderDropdown();
        });
        dropdown.appendChild(item);
      }

      const divider = document.createElement('div');
      Object.assign(divider.style, {
        height: '1px',
        background: '#eee',
        margin: '4px 0',
      });
      dropdown.appendChild(divider);

      const toggleItem = document.createElement('div');
      toggleItem.textContent = (includeUndelivered ? '✓ ' : '') + '包含未送达订单';
      Object.assign(toggleItem.style, {
        padding: '10px 16px',
        cursor: 'pointer',
        fontSize: '13px',
        color: includeUndelivered ? '#ff5000' : '#333',
        fontWeight: includeUndelivered ? 'bold' : 'normal',
        background: includeUndelivered ? '#fff5f0' : '#fff',
        whiteSpace: 'nowrap',
      });
      toggleItem.addEventListener('mouseenter', () => { toggleItem.style.background = '#fff5f0'; });
      toggleItem.addEventListener('mouseleave', () => {
        toggleItem.style.background = includeUndelivered ? '#fff5f0' : '#fff';
      });
      toggleItem.addEventListener('click', (e) => {
        e.stopPropagation();
        includeUndelivered = !includeUndelivered;
        if (typeof GM_setValue === 'function') GM_setValue('includeUndelivered', includeUndelivered);
        renderDropdown();
      });
      dropdown.appendChild(toggleItem);
    }
    renderDropdown();

    chevron.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdown.style.display = dropdown.style.display === 'none' ? 'block' : 'none';
    });
    document.addEventListener('click', () => { dropdown.style.display = 'none'; });

    mainBtn.addEventListener('click', extractOrders);
    mainBtn.addEventListener('mouseenter', () => { mainBtn.style.background = '#e04800'; });
    mainBtn.addEventListener('mouseleave', () => { mainBtn.style.background = '#ff5000'; });
    chevron.addEventListener('mouseenter', () => { chevron.style.background = '#c03800'; });
    chevron.addEventListener('mouseleave', () => { chevron.style.background = '#e04800'; });

    container.appendChild(mainBtn);
    container.appendChild(chevron);
    container.appendChild(dropdown);
    document.body.appendChild(container);
    return container;
  }

  function showToast(message, duration = 3000) {
    const toast = document.createElement('div');
    toast.textContent = message;
    Object.assign(toast.style, {
      position: 'fixed',
      top: '20px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '999999',
      padding: '12px 24px',
      background: '#333',
      color: '#fff',
      borderRadius: '6px',
      fontSize: '14px',
      boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
    });
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), duration);
  }

  // --- MD5 implementation for mtop signing ---
  function md5(string) {
    function rotateLeft(val, shift) { return (val << shift) | (val >>> (32 - shift)); }
    function addUnsigned(x, y) {
      const x8 = x & 0x80000000, y8 = y & 0x80000000;
      const x4 = x & 0x40000000, y4 = y & 0x40000000;
      const result = (x & 0x3FFFFFFF) + (y & 0x3FFFFFFF);
      if (x4 & y4) return result ^ 0x80000000 ^ x8 ^ y8;
      if (x4 | y4) {
        if (result & 0x40000000) return result ^ 0xC0000000 ^ x8 ^ y8;
        return result ^ 0x40000000 ^ x8 ^ y8;
      }
      return result ^ x8 ^ y8;
    }
    function F(x, y, z) { return (x & y) | (~x & z); }
    function G(x, y, z) { return (x & z) | (y & ~z); }
    function H(x, y, z) { return x ^ y ^ z; }
    function I(x, y, z) { return y ^ (x | ~z); }
    function FF(a, b, c, d, x, s, ac) { a = addUnsigned(a, addUnsigned(addUnsigned(F(b, c, d), x), ac)); return addUnsigned(rotateLeft(a, s), b); }
    function GG(a, b, c, d, x, s, ac) { a = addUnsigned(a, addUnsigned(addUnsigned(G(b, c, d), x), ac)); return addUnsigned(rotateLeft(a, s), b); }
    function HH(a, b, c, d, x, s, ac) { a = addUnsigned(a, addUnsigned(addUnsigned(H(b, c, d), x), ac)); return addUnsigned(rotateLeft(a, s), b); }
    function II(a, b, c, d, x, s, ac) { a = addUnsigned(a, addUnsigned(addUnsigned(I(b, c, d), x), ac)); return addUnsigned(rotateLeft(a, s), b); }
    function convertToWordArray(str) {
      const len = str.length;
      const numWords = (((len + 8) >>> 6) + 1) * 16;
      const wordArray = new Array(numWords - 1);
      for (let i = 0; i < numWords; i++) wordArray[i] = 0;
      for (let i = 0; i < len; i++) wordArray[i >>> 2] |= str.charCodeAt(i) << ((i % 4) * 8);
      wordArray[len >>> 2] |= 0x80 << ((len % 4) * 8);
      wordArray[numWords - 2] = len << 3;
      return wordArray;
    }
    function wordToHex(val) {
      let result = '';
      for (let i = 0; i <= 3; i++) {
        const byte = (val >>> (i * 8)) & 255;
        result += ('0' + byte.toString(16)).slice(-2);
      }
      return result;
    }
    const encoded = encodeURIComponent(string);
    const utf8 = encoded.replace(/%([0-9A-F]{2})/g, (_, p1) => String.fromCharCode(parseInt(p1, 16)));
    const x = convertToWordArray(utf8);
    let a = 0x67452301, b = 0xEFCDAB89, c = 0x98BADCFE, d = 0x10325476;
    for (let k = 0; k < x.length; k += 16) {
      const AA = a, BB = b, CC = c, DD = d;
      a = FF(a, b, c, d, x[k+0], 7, 0xD76AA478); d = FF(d, a, b, c, x[k+1], 12, 0xE8C7B756);
      c = FF(c, d, a, b, x[k+2], 17, 0x242070DB); b = FF(b, c, d, a, x[k+3], 22, 0xC1BDCEEE);
      a = FF(a, b, c, d, x[k+4], 7, 0xF57C0FAF); d = FF(d, a, b, c, x[k+5], 12, 0x4787C62A);
      c = FF(c, d, a, b, x[k+6], 17, 0xA8304613); b = FF(b, c, d, a, x[k+7], 22, 0xFD469501);
      a = FF(a, b, c, d, x[k+8], 7, 0x698098D8); d = FF(d, a, b, c, x[k+9], 12, 0x8B44F7AF);
      c = FF(c, d, a, b, x[k+10], 17, 0xFFFF5BB1); b = FF(b, c, d, a, x[k+11], 22, 0x895CD7BE);
      a = FF(a, b, c, d, x[k+12], 7, 0x6B901122); d = FF(d, a, b, c, x[k+13], 12, 0xFD987193);
      c = FF(c, d, a, b, x[k+14], 17, 0xA679438E); b = FF(b, c, d, a, x[k+15], 22, 0x49B40821);
      a = GG(a, b, c, d, x[k+1], 5, 0xF61E2562); d = GG(d, a, b, c, x[k+6], 9, 0xC040B340);
      c = GG(c, d, a, b, x[k+11], 14, 0x265E5A51); b = GG(b, c, d, a, x[k+0], 20, 0xE9B6C7AA);
      a = GG(a, b, c, d, x[k+5], 5, 0xD62F105D); d = GG(d, a, b, c, x[k+10], 9, 0x02441453);
      c = GG(c, d, a, b, x[k+15], 14, 0xD8A1E681); b = GG(b, c, d, a, x[k+4], 20, 0xE7D3FBC8);
      a = GG(a, b, c, d, x[k+9], 5, 0x21E1CDE6); d = GG(d, a, b, c, x[k+14], 9, 0xC33707D6);
      c = GG(c, d, a, b, x[k+3], 14, 0xF4D50D87); b = GG(b, c, d, a, x[k+8], 20, 0x455A14ED);
      a = GG(a, b, c, d, x[k+13], 5, 0xA9E3E905); d = GG(d, a, b, c, x[k+2], 9, 0xFCEFA3F8);
      c = GG(c, d, a, b, x[k+7], 14, 0x676F02D9); b = GG(b, c, d, a, x[k+12], 20, 0x8D2A4C8A);
      a = HH(a, b, c, d, x[k+5], 4, 0xFFFA3942); d = HH(d, a, b, c, x[k+8], 11, 0x8771F681);
      c = HH(c, d, a, b, x[k+11], 16, 0x6D9D6122); b = HH(b, c, d, a, x[k+14], 23, 0xFDE5380C);
      a = HH(a, b, c, d, x[k+1], 4, 0xA4BEEA44); d = HH(d, a, b, c, x[k+4], 11, 0x4BDECFA9);
      c = HH(c, d, a, b, x[k+7], 16, 0xF6BB4B60); b = HH(b, c, d, a, x[k+10], 23, 0xBEBFBC70);
      a = HH(a, b, c, d, x[k+13], 4, 0x289B7EC6); d = HH(d, a, b, c, x[k+0], 11, 0xEAA127FA);
      c = HH(c, d, a, b, x[k+3], 16, 0xD4EF3085); b = HH(b, c, d, a, x[k+6], 23, 0x04881D05);
      a = HH(a, b, c, d, x[k+9], 4, 0xD9D4D039); d = HH(d, a, b, c, x[k+12], 11, 0xE6DB99E5);
      c = HH(c, d, a, b, x[k+15], 16, 0x1FA27CF8); b = HH(b, c, d, a, x[k+2], 23, 0xC4AC5665);
      a = II(a, b, c, d, x[k+0], 6, 0xF4292244); d = II(d, a, b, c, x[k+7], 10, 0x432AFF97);
      c = II(c, d, a, b, x[k+14], 15, 0xAB9423A7); b = II(b, c, d, a, x[k+5], 21, 0xFC93A039);
      a = II(a, b, c, d, x[k+12], 6, 0x655B59C3); d = II(d, a, b, c, x[k+3], 10, 0x8F0CCC92);
      c = II(c, d, a, b, x[k+10], 15, 0xFFEFF47D); b = II(b, c, d, a, x[k+1], 21, 0x85845DD1);
      a = II(a, b, c, d, x[k+8], 6, 0x6FA87E4F); d = II(d, a, b, c, x[k+15], 10, 0xFE2CE6E0);
      c = II(c, d, a, b, x[k+6], 15, 0xA3014314); b = II(b, c, d, a, x[k+13], 21, 0x4E0811A1);
      a = II(a, b, c, d, x[k+4], 6, 0xF7537E82); d = II(d, a, b, c, x[k+11], 10, 0xBD3AF235);
      c = II(c, d, a, b, x[k+2], 15, 0x2AD7D2BB); b = II(b, c, d, a, x[k+9], 21, 0xEB86D391);
      a = addUnsigned(a, AA); b = addUnsigned(b, BB); c = addUnsigned(c, CC); d = addUnsigned(d, DD);
    }
    return wordToHex(a) + wordToHex(b) + wordToHex(c) + wordToHex(d);
  }

  // --- Mtop API caller via GM_xmlhttpRequest ---
  const APP_KEY = '12574478';
  // Spacing between per-package detail queries; bursts trip risk control.
  const PKG_QUERY_GAP_MS = 400;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Token failures return the SUCCESS-less ret codes below and refresh the
  // _m_h5_tk cookie on the failed response. This is common on the first call
  // after page load (before Taobao's JS has seeded the token) or under a burst
  // of parallel requests, so a single retry with the refreshed token recovers.
  const TOKEN_FAIL_RE = /TOKEN|ILLEGAL_ACCESS/i;

  function readH5Token() {
    const m = document.cookie.match(/_m_h5_tk=([^;]+)/);
    return m ? m[1].split('_')[0] : '';
  }

  // One signed attempt; resolves the parsed json regardless of ret code so the
  // caller can inspect it and decide whether to retry.
  function mtopRequestOnce(api, version, dataStr, token) {
    const t = Date.now().toString();
    const sign = md5(`${token}&${t}&${APP_KEY}&${dataStr}`);

    const params = new URLSearchParams({
      jsv: '2.7.0',
      appKey: APP_KEY,
      t,
      sign,
      api,
      v: version,
      needLogin: 'true',
      LoginRequest: 'true',
      type: 'originaljson',
      dataType: 'json',
      timeout: '20000',
      ttid: '#t#ip##_h5_web_default',
      data: dataStr,
    });

    const url = `https://h5api.m.taobao.com/h5/${api}/${version}/?${params.toString()}`;

    // Page-context fetch keeps the request same-site, so session cookies
    // (SameSite=Lax) are attached, and the token-refresh Set-Cookie of a
    // failed attempt lands in the browser jar for mtopRequest's retry.
    // GM_xmlhttpRequest runs outside the page's cookie context — session
    // cookies are not attached and every call fails with no login.
    const viaFetch = fetch(url, { credentials: 'include' }).then((resp) => {
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return resp.json();
    });

    if (typeof GM_xmlhttpRequest !== 'function') return viaFetch;

    // Fall back to GM_xmlhttpRequest only on a page-fetch network failure.
    return viaFetch.catch(() => new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        headers: { Referer: 'https://market.m.taobao.com/' },
        onload: (resp) => {
          try {
            resolve(JSON.parse(resp.responseText));
          } catch (e) { reject(e); }
        },
        onerror: (err) => reject(err),
      });
    }));
  }

  // Return json.data on SUCCESS, else throw the ret code.
  function unwrap(json) {
    const ret = json && json.ret && json.ret[0] ? json.ret[0] : '';
    if (ret.startsWith('SUCCESS')) return json.data;
    throw new Error(ret || 'unknown error');
  }

  // Page globals (lib.mtop) are only visible through unsafeWindow when the
  // manager sandboxes us (@grant GM_* does); in page context unsafeWindow is
  // undefined and window itself is the page's window.
  const pageWindow = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;

  function mtopRequest(api, version, data) {
    // Preferred path: the page's own lib.mtop client. It signs with the live
    // session, attaches the anti-bot tokens (x5sec / wua) that Taobao risk
    // control requires, and transparently handles token refresh — a raw signed
    // fetch gets flagged (RGV587 captcha punish) and yields empty statuses.
    if (pageWindow && pageWindow.lib && pageWindow.lib.mtop && typeof pageWindow.lib.mtop.request === 'function') {
      return pageWindow.lib.mtop.request({
        api,
        v: version,
        data,
        type: 'get',
        dataType: 'jsonp',
        needLogin: true,
        LoginRequest: true,
        timeout: 20000,
        ttid: '#t#ip##_h5_web_default',
        preventFallback: true,
        isSec: 0,
        ecode: 0,
      }).then(unwrapLibMtop);
    }

    // Fallback: hand-rolled signed fetch (same-site so cookies attach).
    const dataStr = JSON.stringify(data);
    return mtopRequestOnce(api, version, dataStr, readH5Token()).then((json) => {
      const ret = json && json.ret && json.ret[0] ? json.ret[0] : '';
      if (!ret.startsWith('SUCCESS') && TOKEN_FAIL_RE.test(ret)) {
        // Stale/unseeded token: the failed response refreshed the _m_h5_tk
        // cookie, so re-sign with it and retry once.
        return mtopRequestOnce(api, version, dataStr, readH5Token()).then(unwrap);
      }
      return unwrap(json);
    });
  }

  // lib.mtop resolves {api, v, ret, data: {container, data: {...}}} — the real
  // payload is one level deeper. Rejects carry .ret with the error code.
  function unwrapLibMtop(d) {
    const ret = d && d.ret && d.ret[0] ? d.ret[0] : '';
    if (ret.startsWith('SUCCESS')) return d.data;
    throw new Error(ret || 'unknown error');
  }

  // The tracking detail page is the source of truth for delivery. The order
  // list page can lag behind (e.g. it still shows 卖家已发货 while the package
  // is already 已签收), so status is taken from the logistics detail API — the
  // same data the tracking page renders. The authoritative signal is the
  // package headline (data.package.fields.title, e.g. 已签收 / 派送中 / 运输中);
  // we scan its text for the delivered / out-for-delivery markers.
  const DELIVERED_RE = /已签收|本人签收|已妥投|已代收|已投递|快递柜.{0,4}签收|驿站.{0,4}签收|门卫.{0,4}签收/;
  const OUT_FOR_DELIVERY_RE = /派件中|派送中|正在派送|正在为您派送|派件员/;

  function scanLogisticsStatus(text) {
    if (!text) return '';
    if (DELIVERED_RE.test(text)) return '已签收';
    if (OUT_FOR_DELIVERY_RE.test(text)) return '派件中';
    return '';
  }

  // Read delivery status from a resolved detail payload (mtopRequest already
  // unwraps to json.data, so dataObj here is the inner `data` object). Prefer
  // the package headline title; fall back to scanning trace lines.
  function statusFromDataObj(dataObj) {
    const headline = dataObj && dataObj.package && dataObj.package.fields
      ? dataObj.package.fields.title : '';
    const fromHeadline = scanLogisticsStatus(headline);
    if (fromHeadline) return fromHeadline;
    const fromBody = scanLogisticsStatus(JSON.stringify(dataObj || {}));
    if (fromBody) return fromBody;
    if (includeUndelivered && headline) return headline.trim();
    return '';
  }

  // Extract courier name + tracking number from a detail payload. Taobao spells
  // the key `popupBodyCompony`; its fields hold `name` and `mailNo`.
  function componyFromDataObj(dataObj) {
    const fields = dataObj && dataObj.popupBodyCompony && dataObj.popupBodyCompony.fields
      ? dataObj.popupBodyCompony.fields : {};
    return { company: fields.name || '', trackingNo: fields.mailNo || '' };
  }

  // Recipient line, e.g. "liuyang 168，138****5818，广东省 广州市 ...". Taobao
  // spells the key `popupBodyAdress`; the recipient name leads its `title`.
  function recipientFromDataObj(dataObj) {
    return dataObj && dataObj.popupBodyAdress && dataObj.popupBodyAdress.fields
      ? (dataObj.popupBodyAdress.fields.title || '') : '';
  }

  // --- Fetch company name + delivery status for a specific package ---
  async function fetchPackageDetail(orderId, logisticsOrderId, mailNo) {
    try {
      const detailData = await mtopRequest(
        'mtop.taobao.logistics.detailorlist.query', '1.0',
        { orderId, logisticsOrderId, mailNo, entrance: 'pc' }
      );
      const detailObj = detailData.data || {};
      return {
        company: componyFromDataObj(detailObj).company,
        status: statusFromDataObj(detailObj),
        // The list response for multi-package orders has no popupBodyAdress;
        // only the per-package detail payload carries the recipient.
        recipient: recipientFromDataObj(detailObj),
      };
    } catch (e) {
      return { company: '', status: '' };
    }
  }

  // Fallback tracking source: transit_step.do (fast, no signing). Only used to
  // fill in company / tracking number if the detail payload lacks them.
  async function fetchTransitStep(orderId) {
    try {
      const resp = await fetch(
        `//buyertrade.taobao.com/trade/json/transit_step.do?bizOrderId=${orderId}`,
        { credentials: 'include' }
      );
      const buf = await resp.arrayBuffer();
      const data = JSON.parse(new TextDecoder('gbk').decode(buf));
      if (data.isSuccess === 'true' && data.expressId) {
        return { company: data.expressName || '', trackingNo: data.expressId || '' };
      }
    } catch (e) {
      console.warn(`[订单提取] transit_step失败 orderId=${orderId}`, e);
    }
    return null;
  }

  async function fetchLogistics(orderId) {
    // The logistics detail query (tracking detail page's data source) drives
    // delivery status. For single-package orders it returns the package headline
    // plus company/tracking directly; multi-package orders expose pakcage_* keys.
    // Fire the transit_step fallback in parallel — they're independent.
    const [simpleResult, listData] = await Promise.all([
      fetchTransitStep(orderId),
      mtopRequest('mtop.taobao.logistics.detailorlist.query', '1.0',
        { orderId, type: 'list', entrance: 'pc' }).catch((e) => {
        console.warn(`[订单提取] mtop物流查询失败 orderId=${orderId}`, e);
        return null;
      }),
    ]);

    // Without the detail payload we cannot trust status; emit nothing.
    if (!listData) return [];

    const dataObj = listData.data || {};
    const recipient = recipientFromDataObj(dataObj);

    const packages = [];
    for (const [key, val] of Object.entries(dataObj)) {
      if (key.startsWith('pakcage_') && val.fields && val.fields.rightBtnUrl) {
        const urlMatch = val.fields.rightBtnUrl.match(/logisticsOrderId=([^&]+).*mailNo=([^&]+)/);
        if (urlMatch) {
          packages.push({ logisticsOrderId: urlMatch[1], mailNo: urlMatch[2] });
        }
      }
    }

    if (packages.length > 1) {
      // Multi-package: query each package for its own company + status, spaced
      // out slightly — bursts of parallel mtop calls trip risk control (RGV587).
      // Recipient comes from each package detail (the list response has no
      // popupBodyAdress for multi-package orders, so it would be '').
      const results = [];
      for (const pkg of packages) {
        const detail = await fetchPackageDetail(orderId, pkg.logisticsOrderId, pkg.mailNo);
        const isSimple = simpleResult && pkg.mailNo === simpleResult.trackingNo;
        const company = detail.company || (isSimple ? simpleResult.company : '');
        results.push({ company, trackingNo: pkg.mailNo, status: detail.status, recipient: detail.recipient });
        await sleep(PKG_QUERY_GAP_MS);
      }
      return results;
    }

    // Single package: status + company + tracking come from this payload.
    const status = statusFromDataObj(dataObj);
    const compony = componyFromDataObj(dataObj);
    const company = compony.company || (simpleResult ? simpleResult.company : '');
    const trackingNo = compony.trackingNo || (simpleResult ? simpleResult.trackingNo : '');
    return [{ company, trackingNo, status, recipient }];
  }

  // --- New version parser ---
  function parseNewVersion(cutoffStr) {
    const containers = document.querySelectorAll('[id^="shopOrderContainer_"]');
    console.log(`[订单提取] 新版: 找到 ${containers.length} 个订单容器, cutoff=${cutoffStr}`);
    const orders = [];

    for (const container of containers) {
      const dateEl = container.querySelector('[class*="shopInfoOrderTime"]');
      if (!dateEl) continue;
      const dateStr = dateEl.textContent.trim();
      if (dateStr < cutoffStr) continue;

      const orderId = container.id.replace('shopOrderContainer_', '');

      const containerText = container.textContent;
      if (containerText.includes('官方直邮') || containerText.includes('海外运费')) continue;

      const titleEls = container.querySelectorAll('a[class*="title--"] [class*="titleText"]');
      const items = [];
      for (const t of titleEls) {
        const name = t.textContent.trim();
        if (name) items.push({ name, price: '' });
      }

      const paidEl = container.querySelector('[class*="priceReal"]');
      const paid = paidEl ? paidEl.textContent.trim().replace('实付款', '') : '';

      if (items.length > 0) {
        orders.push({ orderId, date: dateStr, items, paid });
      }
    }

    return orders;
  }

  // --- Current version parser (div-based layout) ---
  function parseCurrentVersion(cutoffStr) {
    const itemLinks = document.querySelectorAll('a[href*="item.taobao.com"][href*="mi_id"]');
    console.log(`[订单提取] 当前版: 找到 ${itemLinks.length} 个商品链接, cutoff=${cutoffStr}`);

    const orderMap = {};

    for (const a of itemLinks) {
      const rawText = a.textContent;
      if (!rawText.includes('[交易快照]')) continue;
      const titleText = rawText.replace(/\[交易快照\]/g, '').trim();
      if (!titleText || titleText.length < 4) continue;

      const href = a.getAttribute('href') || '';
      const miIdMatch = href.match(/mi_id=([^&]+)/);
      const miId = miIdMatch ? miIdMatch[1] : '';

      let container = a.parentElement;
      for (let i = 0; i < 10; i++) {
        if (!container || !container.parentElement) break;
        container = container.parentElement;
        const text = container.textContent;
        if (text.includes('订单号:') && text.includes('实付款')) break;
      }
      if (!container) continue;

      const text = container.textContent;
      const dateMatch = text.match(/(\d{4}-\d{2}-\d{2})/);
      if (!dateMatch || dateMatch[1] < cutoffStr) continue;

      const orderIdMatch = text.match(/订单号:\s*(\d+)/);
      if (!orderIdMatch) continue;
      const orderId = orderIdMatch[1];

      if (text.includes('官方直邮') || text.includes('海外运费')) continue;

      if (!orderMap[orderId]) {
        const paidMatch = text.match(/实付款￥?([\d.]+)/);
        orderMap[orderId] = {
          orderId,
          date: dateMatch[1],
          items: [],
          paid: paidMatch ? '￥' + paidMatch[1] : '',
          _seenItemIds: new Set(),
        };
      }

      const key = miId || (href + titleText);
      if (orderMap[orderId]._seenItemIds.has(key)) continue;
      orderMap[orderId]._seenItemIds.add(key);

      let price = '';
      let priceContainer = a.parentElement;
      for (let i = 0; i < 5; i++) {
        if (!priceContainer) break;
        const sibling = priceContainer.nextElementSibling;
        if (sibling) {
          const sibText = sibling.textContent;
          const m = sibText.match(/￥([\d.]+)/);
          if (m) { price = m[1]; break; }
        }
        priceContainer = priceContainer.parentElement;
      }

      if (price && parseFloat(price) === 0) continue;
      orderMap[orderId].items.push({ name: titleText, price });
    }

    const results = Object.values(orderMap);
    results.forEach(o => delete o._seenItemIds);
    return results;
  }

  // A product-detail link across Taobao and Tmall. Tmall Supermarket (天猫超市)
  // orders use chaoshi.tmall.com/detail/view_detail.htm and regular Tmall uses
  // detail.tmall.com — matching only item.taobao.com silently drops those.
  function isDetailLink(href) {
    return /item\.taobao\.com|detail\.tmall\.com|tmall\.com\/detail\/view_detail/.test(href);
  }

  // --- Old version parser (table-based) ---
  function parseOldVersion(cutoffStr) {
    const orderTables = document.querySelectorAll('table[class*="bought-wrapper-mod__table"]');
    console.log(`[订单提取] 旧版: 找到 ${orderTables.length} 个订单表格, cutoff=${cutoffStr}`);
    const orders = [];

    for (const table of orderTables) {
      const headCell = table.querySelector('[class*="head-info-cell"]');
      if (!headCell) continue;

      const dateEl = headCell.querySelector('[class*="create-time"]');
      const dateStr = dateEl ? dateEl.textContent.trim() : '';
      if (!dateStr || dateStr < cutoffStr) continue;

      const reactIdEl = headCell.querySelector('[data-reactid*="order-"]');
      const reactId = reactIdEl ? reactIdEl.getAttribute('data-reactid') : '';
      const orderIdMatch = reactId.match(/order-(\d+)/);
      const orderId = orderIdMatch ? orderIdMatch[1] : '';
      if (!orderId) continue;

      const tableText = table.textContent;
      if (tableText.includes('官方直邮') || tableText.includes('海外运费')) continue;

      const rows = table.querySelectorAll('tr');
      const items = [];
      let paid = '';

      for (const row of rows) {
        const cells = row.querySelectorAll('td');
        if (cells.length < 4) continue;

        const firstCell = cells[0];
        if (firstCell.className.includes('head-info-cell')) continue;
        if (!firstCell.className.includes('sol-mod__no-br')) continue;

        const itemLinks = firstCell.querySelectorAll('a');
        for (const a of itemLinks) {
          const href = a.getAttribute('href') || '';
          const text = a.textContent.trim();
          // Product-detail link: Taobao (item.taobao.com) or Tmall — regular
          // (detail.tmall.com) and Supermarket/天猫超市 (…/detail/view_detail.htm).
          if (isDetailLink(href) && text.length > 0) {
            let price = '';
            if (cells.length >= 2) {
              const priceText = cells[1].textContent.trim();
              const m = priceText.match(/[￥¥]([\d.]+)/);
              if (m) price = m[1];
            }
            items.push({ name: text, price });
            break;
          }
        }

        if (cells.length >= 5 && !paid) {
          const paidText = cells[4].textContent.trim();
          const match = paidText.match(/[￥¥]([\d.]+)/);
          if (match) paid = '￥' + match[1];
        }
      }

      if (items.length > 0) {
        orders.push({ orderId, date: dateStr, items, paid });
      }
    }

    return orders;
  }

  function parseOrdersFromDOM() {
    const cutoffStr = getCutoffStr();
    if (isNewVersion()) {
      return parseNewVersion(cutoffStr);
    }
    const tables = document.querySelectorAll('table[class*="bought-wrapper-mod__table"]');
    if (tables.length > 0) {
      return parseOldVersion(cutoffStr);
    }
    return parseCurrentVersion(cutoffStr);
  }

  // Taobao can discount individual items, so the sum of listed item prices can
  // exceed the actual paid total (实付款). When they disagree, allocate the paid
  // total across items proportionally to their listed prices, with the last row
  // absorbing rounding so rows always sum exactly to the paid total.
  function splitPaidTotal(items, paidStr) {
    const total = parseFloat(String(paidStr).replace(/[￥¥]/g, '')) || 0;
    const listed = items.map(it => parseFloat(it.price) || 0);
    const listedSum = listed.reduce((a, b) => a + b, 0);
    if (!(total > 0) || Math.abs(listedSum - total) <= 0.005) {
      return items.map(it => it.price || '');
    }
    let shares;
    if (listedSum > 0) {
      shares = listed.map(p => Math.round(p * total / listedSum * 100) / 100);
    } else {
      const even = Math.round(total / items.length * 100) / 100;
      shares = items.map(() => even);
    }
    const headSum = shares.slice(0, -1).reduce((a, b) => a + b, 0);
    shares[shares.length - 1] = Math.round((total - headSum) * 100) / 100;
    return shares.map(p => p.toFixed(2));
  }

  function formatTSV(orders, logisticsMap) {
    const today = new Date();
    const startDate = new Date(today);
    startDate.setDate(startDate.getDate() - daysToLookBack);
    const header = `淘宝订单汇总 (${formatLocalDate(startDate)} ~ ${formatLocalDate(today)})`;
    const colHeader = ['序号', '商品名称', '实付款', '快递公司', '快递单号', '状态'].join('\t');

    const rows = [];
    let seq = 0;
    for (const order of orders) {
      // Delivery status comes from the logistics detail (source of truth), not
      // the order list page. Keep only packages addressed to us (recipient name
      // carries the "168" marker). When includeUndelivered is off, also require
      // a non-empty status (delivered / in transit). When on, keep entries with
      // any status and also surface orders with no logistics record as 待发货.
      const raw = logisticsMap[order.orderId] || [];
      let entries = raw.filter(e => e.recipient.includes(RECIPIENT_MARKER));
      if (!includeUndelivered) entries = entries.filter(e => e.status);
      if (entries.length === 0) {
        if (includeUndelivered && raw.length === 0) {
          entries = [{ company: '', trackingNo: '', status: '待发货', recipient: '' }];
        } else {
          // Surface why an order was dropped — otherwise a missing token, a
          // status miss, or a recipient mismatch all look identical (nothing).
          console.warn(`[订单提取] 跳过订单 ${order.orderId}: ` + (
            raw.length === 0 ? '物流查询无结果（可能令牌失败）'
            : raw.map(e => `[status=${e.status || '空'}, recipient=${e.recipient || '空'}]`).join(', ')
          ));
          continue;
        }
      }
      const items = order.items;

      if (items.length === entries.length && items.length > 1) {
        const prices = splitPaidTotal(items, order.paid);
        for (let i = 0; i < items.length; i++) {
          seq++;
          const name = simplifyItemName(items[i].name);
          rows.push([seq, name, prices[i], entries[i].company, entries[i].trackingNo, entries[i].status].join('\t'));
        }
      } else {
        for (const entry of entries) {
          seq++;
          const name = items.map(it => simplifyItemName(it.name)).join(' + ');
          const price = order.paid.replace(/[￥¥]/g, '');
          rows.push([seq, name, price, entry.company, entry.trackingNo, entry.status].join('\t'));
        }
      }
    }

    return header + '\n' + colHeader + '\n' + rows.join('\n');
  }

  async function extractOrders() {
    const mainBtn = document.getElementById('taobao-order-extractor-main');
    if (mainBtn) {
      mainBtn.innerHTML = '⏳ 提取中...';
      mainBtn.style.pointerEvents = 'none';
    }

    try {
      const orders = parseOrdersFromDOM();
      if (orders.length === 0) {
        const rangeLabel = (RANGE_OPTIONS.find(o => o.days === daysToLookBack) || {}).label || `最近${daysToLookBack}天`;
        showToast(`未找到${rangeLabel}的订单`);
        return;
      }

      const logisticsMap = {};
      const batchSize = 3;
      for (let i = 0; i < orders.length; i += batchSize) {
        const batch = orders.slice(i, i + batchSize);
        const results = await Promise.all(
          batch.map(o => fetchLogistics(o.orderId))
        );
        batch.forEach((o, idx) => { logisticsMap[o.orderId] = results[idx]; });
      }

      const tsv = formatTSV(orders, logisticsMap);

      if (typeof GM_setClipboard === 'function') {
        GM_setClipboard(tsv, 'text');
      } else {
        await navigator.clipboard.writeText(tsv);
      }

      const lineCount = tsv.split('\n').length - 2;
      if (lineCount === 0) {
        showToast('未提取到任何订单（订单均被过滤，详情见控制台）', 5000);
      } else {
        showToast(`✅ 已复制 ${lineCount} 个订单到剪贴板`, 4000);
      }
      console.log('[订单提取] 结果:\n' + tsv);
    } catch (e) {
      console.error('[订单提取] 错误:', e);
      showToast('❌ 提取失败，请查看控制台');
    } finally {
      if (mainBtn) {
        const currentOption = RANGE_OPTIONS.find(o => o.days === daysToLookBack) || RANGE_OPTIONS[0];
        mainBtn.innerHTML = currentOption.btnText;
        mainBtn.style.pointerEvents = 'auto';
      }
    }
  }

  createButton();
})();
