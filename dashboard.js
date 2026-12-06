/**
 * Waline 自定义后台入口
 * 1) 隐藏后台登录页 twitter / facebook 登录图标（只留 github / weibo / qq）
 * 2) 左上角品牌：自定义图标（往来对话 SVG）+ 文字 TK'blog
 * 3) 清掉原版 logo 的伪元素 / 背景图，防止和自定义图标重叠
 * 4) /ui/whoami：给博客提供登录态查询（隐藏 iframe 用，含 token 轮询兜底）
 * 5) /ui/avatar：用邮箱算头像地址（国内镜像）
 * 6) 后台登录页主题跟随博客配色（顶部 THEME 改色值）
 *
 * 放置位置：Waline 服务端项目根目录（与 index.cjs 同级）
 * 生效方式：配合 vercel.json 把 /ui 与 /ui/(.*) 重写到本文件后重新部署
 */

const crypto = require('crypto');

/* ============ 主题颜色：只改这里 ============ */
const THEME = {
  accent: '#34495e',   // 按钮底色，保持不动
  link:   '#8ab4f8',   // 链接文字，亮蓝，深底看得清
  bg:     '#303030',
  card:   '#424242',
  text:   'rgba(255,255,255,.9)',
  muted:  'rgba(255,255,255,.7)',
  border: 'rgba(255,255,255,.12)',
};

const BRAND_LOGO =
  'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 32 32%27%3E%3Cpath d=%27M16 1.5 29 9v14L16 30.5 3 23V9Z%27 fill=%27%232c3e50%27/%3E%3Cpath d=%27M10.5 11.2h11M16 11.2v11.6%27 stroke=%27%23fff%27 stroke-width=%273%27 stroke-linecap=%27round%27/%3E%3C/svg%3E';
const BRAND_TEXT = "TK'blog";

/* ============ 后台主题 CSS（内联注入，先于 admin 脚本执行） ============ */
const THEME_CSS = `
:root{
  --tk-accent:${THEME.accent};
  --tk-link:${THEME.link};
  --tk-bg:${THEME.bg};
  --tk-card:${THEME.card};
  --tk-text:${THEME.text};
  --tk-muted:${THEME.muted};
  --tk-border:${THEME.border};
  --waline-theme-color:${THEME.accent};
  --waline-active-color:${THEME.accent};
  --waline-bg-color:${THEME.card};
  --waline-bg-color-light:${THEME.bg};
  --waline-color:${THEME.text};
  --waline-border-color:${THEME.border};
}
html,body,#app,.waline-wrapper,.wl-panel{
  background:var(--tk-bg)!important;
  color:var(--tk-text)!important;
}
a,a:visited{color:var(--tk-link)!important}
h1,h2,h3,h4,h5,h6,strong,label,.wl-title,.wl-header{color:var(--tk-text)!important}
.wl-meta,.wl-secondary,p,small,.wl-count{color:var(--tk-muted)!important}
input,textarea{
  background:var(--tk-card)!important;
  color:var(--tk-text)!important;
  border:1px solid var(--tk-border)!important;
  border-radius:8px!important;
  box-shadow:none!important;
}
input::placeholder,textarea::placeholder{color:var(--tk-muted)!important}
button,.wl-btn,input[type="submit"]{
  background:var(--tk-accent)!important;
  color:#fff!important;
  border:none!important;
  border-radius:8px!important;
}
button:hover,.wl-btn:hover{filter:brightness(1.12)}
.wl-card,.wl-comment,.wl-editor{
  background:var(--tk-card)!important;
  border-color:var(--tk-border)!important;
}
`;

module.exports = async (req, res) => {
  const url = req.url || '';

  /* 头像地址：whoami 拿到邮箱后调用这里算国内镜像地址 */
  if (url.indexOf('avatar=') !== -1) {
    const m = url.match(/[?&]avatar=([^&]+)/);
    let email = '';
    if (m) {
      try { email = decodeURIComponent(m[1]); } catch (e) { email = m[1]; }
    }
    email = String(email).trim().toLowerCase();
    const hash = crypto.createHash('md5').update(email).digest('hex');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.status(200).send('https://sdn.geekzu.org/avatar/' + hash + '?s=64&d=identicon');
    return res.end();
  }

  /* 博客左下角登录状态查询（含 token 轮询兜底） */
  if (url.indexOf('whoami') !== -1) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(`<!doctype html>
<html><head><meta charset="utf-8"><title>whoami</title></head><body>
<script>
(function () {
  var lastTk = '__none__';
  var lastSig = '__init__';

  function post(user) {
    var sig = JSON.stringify(user || null);
    if (sig === lastSig) return;
    lastSig = sig;
    try { parent.postMessage({ source: 'tink-waline-whoami', user: user || null }, '*'); }
    catch (e) {}
  }

  function getToken() {
    var t = '';
    try {
      t = localStorage.getItem('TOKEN') || sessionStorage.getItem('TOKEN') || window.TOKEN || '';
    } catch (e) {}
    if (t) return t;
    try {
      var w = JSON.parse(localStorage.getItem('WALINE_USER') || 'null');
      if (w && w.token) return w.token;
    } catch (e) {}
    return '';
  }

  function read() {
    var tk = getToken();
    if (tk === lastTk) return;
    lastTk = tk;
    if (!tk) { post(null); return; }

    fetch('/api/token', {
      method: 'GET',
      headers: { 'Authorization': 'Bearer ' + tk }
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || j.errno !== 0 || !j.data || !j.data.objectId) { post(null); return; }
        var d = j.data;
        var own = d.avatar && /^(https?:|data:)/i.test(d.avatar) ? d.avatar : '';

        function finish(av) {
          post({
            display_name: d.display_name || '',
            email: d.email || '',
            type: d.type || '',
            avatarUrl: av || '',
            _token: tk,
            _raw: d
          });
        }

        if (own) { finish(own); return; }
        fetch('/ui/avatar?avatar=' + encodeURIComponent(d.email || ''))
          .then(function (r) { return r.text(); })
          .then(finish)
          .catch(function () { finish(''); });
      })
      .catch(function () { post(null); });
  }

  read();
  setInterval(read, 2000);

  window.addEventListener('message', function (e) {
    if (!e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'tink-waline-refresh') read();
    if (e.data.type === 'tink-waline-sync-token') {
      var tk2 = e.data.token || '';
      if (tk2 && !getToken()) {
        try { localStorage.setItem('TOKEN', tk2); } catch (err) {}
        read();
      }
    }
    if (e.data.type === 'tink-waline-logout') {
      try {
        localStorage.removeItem('TOKEN');
        sessionStorage.removeItem('TOKEN');
        localStorage.removeItem('WALINE_USER');
        window.TOKEN = '';
      } catch (err) {}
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
<title>TK'blog</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style id="tk-admin-theme">${THEME_CSS}</style>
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

/* 弹窗登录成功后通知博客并自动关闭 */
if (window.opener) {
  (function () {
    var sent = false;
    function getToken() {
      var t = '';
      try { t = localStorage.getItem('TOKEN') || sessionStorage.getItem('TOKEN') || window.TOKEN || ''; } catch (e) {}
      if (t) return t;
      try {
        var w = JSON.parse(localStorage.getItem('WALINE_USER') || 'null');
        if (w && w.token) return w.token;
      } catch (e) {}
      return '';
    }
    function check() {
      var tk = getToken();
      if (!sent && tk) {
        sent = true;
        try { window.opener.postMessage({ type: 'tink-waline-login-done', token: tk }, '*'); } catch (e) {}
        setTimeout(function () { try { window.close(); } catch (e) {} }, 600);
      }
    }
    setInterval(check, 500);
    window.addEventListener('load', check);
  })();
}
</script>
</body>
</html>`);

  return res.end();
};
