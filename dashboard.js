/**
 * Waline 自定义后台入口
 * 1) 隐藏后台登录页 twitter / facebook 登录图标（只留 github / weibo / qq）
 * 2) 左上角品牌：自定义图标（往来对话 SVG）+ 文字 tink'say
 * 3) 清掉原版 logo 的伪元素 / 背景图，防止和自定义图标重叠
 * 4) /ui/whoami：给博客提供登录态查询（隐藏 iframe 用），带 /api/token 补全头像
 *
 * 放置位置：Waline 服务端项目根目录（与 index.cjs 同级）
 * 生效方式：配合 vercel.json 把 /ui 与 /ui/(.*) 重写到本文件后重新部署
 */

const BRAND_LOGO =
  'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 32 32%27 fill=%27none%27 stroke=%27%232c3e50%27 stroke-width=%272%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27%3E%3Cpath d=%27M6 3h11a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-6l-4 3v-3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z%27/%3E%3Cpath d=%27M7 8h6M7 12h4%27/%3E%3Cpath d=%27M21 16h6a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3h-3l-4 3v-3h-2a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3Z%27/%3E%3Cpath d=%27M19.5 21.5l2.5 2.5 4-4%27/%3E%3C/svg%3E';
const BRAND_TEXT = "tink'say";

module.exports = async (req, res) => {
  const url = req.url || '';

  /* 博客左下角登录状态：隐藏 iframe 来这里读 */
  if (url.indexOf('whoami') !== -1) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(`<!doctype html>
<html><head><meta charset="utf-8"><title>whoami</title></head><body>
<script>
(function () {
  function post(user) {
    try { parent.postMessage({ source: 'tink-waline-whoami', user: user || null }, '*'); }
    catch (e) {}
  }

  function findSession() {
    var keys = [];
    try { keys = Object.keys(localStorage); } catch (e) {}
    for (var i = 0; i < keys.length; i++) {
      var raw = localStorage.getItem(keys[i]);
      if (!raw) continue;
      var o = null;
      try { o = JSON.parse(raw); } catch (e) {}
      if (o && typeof o === 'object' && o.token) {
        return { key: keys[i], data: o };
      }
    }
    return null;
  }

  function normalize(u) {
    if (!u) return null;
    return {
      display_name: u.display_name || u.nick || '',
      avatar: u.avatar || '',
      mailMd5: u.mailMd5 || u.md5 || '',
      email: u.email || '',
      type: u.type || ''
    };
  }

  function read() {
    var s = findSession();
    if (!s) { post(null); return; }

    /* 先用本地数据秒回一次，避免等待网络 */
    post(normalize(s.data));

    /* 再用 token 向服务端要权威用户信息，头像 / mailMd5 在这里 */
    fetch('/api/token', {
      method: 'GET',
      headers: { 'Authorization': 'Bearer ' + s.data.token },
      credentials: 'same-origin'
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && !j.errno && j.data) post(normalize(j.data));
      })
      .catch(function () {});
  }

  read();
  window.addEventListener('storage', read);

  window.addEventListener('message', function (e) {
    if (!e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'tink-waline-refresh') { read(); return; }
    if (e.data.type === 'tink-waline-logout') {
      var s = findSession();
      if (s) {
        try { localStorage.removeItem(s.key); } catch (err) {}
        try {
          fetch('/api/token', {
            method: 'DELETE',
            headers: { 'Authorization': 'Bearer ' + s.data.token },
            credentials: 'same-origin'
          });
        } catch (err) {}
      }
      post(null);
    }
  });
})();
</script>
</body></html>`);
    return res.end();
  }

  /* 原有后台逻辑 */
  const host = req.headers.host || '';
  const serverURL =
    (process.env.SERVER_URL || 'https://' + host).replace(/\/+$/, '') + '/api/';

  res.setHeader('Content-Type', 'text/html');
  res.status(200).send(`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>tink'say</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
</head>
<body>
<script>
window.SITE_URL = ${JSON.stringify(process.env.SITE_URL || '')};
window.SITE_NAME = ${JSON.stringify(process.env.SITE_NAME || '')};
window.recaptchaV3Key = ${JSON.stringify(process.env.RECAPTCHA_V3_KEY || null)};
window.turnstileKey = ${JSON.stringify(process.env.TURNSTILE_KEY || null)};
window.serverURL = ${JSON.stringify(serverURL)};

window.oauthServices = [
  { name: 'github' },
  { name: 'weibo' },
  { name: 'qq' }
];
window.__brandLogo = ${JSON.stringify(BRAND_LOGO)};
window.__brandText = ${JSON.stringify(BRAND_TEXT)};
</script>
<script src="${process.env.WALINE_ADMIN_MODULE_ASSET_URL || '//unpkg.com/@waline/admin'}"></script>
<script>
(function () {
  var LOGO = window.__brandLogo;
  var TEXT = window.__brandText;

  var st = document.createElement('style');
  st.textContent =
    '.waline-brand-mark::before,.waline-brand-mark::after,' +
    '.waline-brand-link::before,.waline-brand-link::after,' +
    '.waline-brand::before,.waline-brand::after{' +
    'content:none!important;display:none!important;background-image:none!important}' +
    '.waline-brand-mark{background-image:none!important}' +
    '.waline-brand-mark>*:not(img){display:none!important}';
  (document.head || document.documentElement).appendChild(st);

  function applyBrand() {
    var t = document.querySelector('.waline-brand-copy strong');
    if (t && t.textContent !== TEXT) t.textContent = TEXT;

    var m = document.querySelector('.waline-brand-mark');
    if (!m) return;

    if (LOGO) {
      m.style.setProperty('background-image', 'none', 'important');

      if (m.getAttribute('data-brand') !== '1') {
        m.setAttribute('data-brand', '1');
        m.style.display = '';
        m.style.width = '28px';
        m.style.height = '28px';
        m.style.alignItems = 'center';
        m.style.justifyContent = 'center';
        m.innerHTML =
          '<img src="' + LOGO + '" alt="" style="width:100%;height:100%;object-fit:contain">';
      }

      var list = m.querySelectorAll('img,svg');
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        var src = el.getAttribute('src') || '';
        var own =
          el.tagName.toLowerCase() === 'img' &&
          src.indexOf('data:image/svg+xml') === 0 &&
          (src.indexOf('27ae60') !== -1 || src.indexOf('2c3e50') !== -1);
        if (!own) el.style.setProperty('display', 'none', 'important');
      }
    } else if (m.style.display !== 'none') {
      m.style.display = 'none';
    }
  }

  applyBrand();
  try {
    new MutationObserver(applyBrand).observe(document.body, {
      childList: true, subtree: true, characterData: true
    });
  } catch (e) {}
  window.addEventListener('load', applyBrand);
  setInterval(applyBrand, 1000);
})();
</script>
</body>
</html>`);

  return res.end();
};
