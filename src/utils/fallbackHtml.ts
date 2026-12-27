export type FallbackTemplateKind =
  | 'football'
  | 'wallet'
  | 'social'
  | 'shop'
  | 'playstore'
  | 'chat'
  | 'business'
  | 'workspace';

export function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function detectFallbackKind(prompt: string): FallbackTemplateKind {
  const p = (prompt ?? '').toLowerCase();
  if (
    /\b(football|soccer|espn|scoreboard|premier\s*league|laliga|la\s*liga|bundesliga|serie\s*a|ligue\s*1|champions\s*league|eng\.1|esp\.1|ger\.1|ita\.1|fra\.1|uefa\.champions|live\s*scores?)\b/.test(
      p
    )
  ) {
    return 'football';
  }
  if (/\b(play\s*store|app\s*store|novaplay|apk|installable|game\s*store)\b/.test(p)) {
    return 'playstore';
  }
  if (/\b(wallet|vaultpay|bank|banking|finance|budget|crypto|ledger|savings|debit\s*card|credit\s*card|expense|send\s*money)\b/.test(p)) {
    return 'wallet';
  }
  if (/\b(shop|storefront|atelier|ecommerce|e-commerce|cart|checkout|merch|retail|wishlist|product\s*cards?)\b/.test(p)) {
    return 'shop';
  }
  if (/\b(social|pulsefeed|feed|stories|follower|followers|community|instagram|likes?)\b/.test(p)) {
    return 'social';
  }
  if (/\b(chat|signalroom|messenger|inbox|dm|conversation|whatsapp|slack|messages?)\b/.test(p)) {
    return 'chat';
  }
  if (/\b(business|agency|kestrel|company|website|landing|consulting|pricing|faq)\b/.test(p)) {
    return 'business';
  }
  if (/\b(store|buy|product|marketplace)\b/.test(p)) {
    return 'shop';
  }
  if (/\b(money|payment|balance)\b/.test(p)) {
    return 'wallet';
  }
  return 'workspace';
}

export function deriveAppNameFromPrompt(prompt: string, kind: FallbackTemplateKind): string {
  const calledMatch = prompt.match(/(?:called|named|for)\s+([A-Z][A-Za-z0-9]+(?:\s+[A-Z][A-Za-z0-9]+)?)/);
  if (calledMatch && calledMatch[1]) {
    const candidate = calledMatch[1].trim();
    if (candidate.length >= 2 && candidate.length <= 28) {
      return candidate;
    }
  }
  switch (kind) {
    case 'football':
      return 'Live Football Scores';
    case 'wallet':
      return 'VaultPay';
    case 'social':
      return 'PulseFeed';
    case 'shop':
      return 'Atelier Drop';
    case 'playstore':
      return 'NovaPlay';
    case 'chat':
      return 'SignalRoom';
    case 'business':
      return 'Kestrel Studio';
    default:
      return 'Studio App';
  }
}

function baseDocument(title: string, bodyContent: string, scriptContent: string): string {
  const safeTitle = escapeHtml(title);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle}</title>
<style>
  :root {
    --bg: #09090d;
    --surface: #111118;
    --raised: #191924;
    --border: #262634;
    --ink: #f4f3f8;
    --muted: #a6a3b8;
    --purple: #7c3aed;
    --purple-soft: #a78bfa;
    --yellow: #facc15;
    --danger: #f43f5e;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: var(--bg); color: var(--ink); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; min-height: 100%; -webkit-font-smoothing: antialiased; }
  body { padding-bottom: 84px; }
  header { position: sticky; top: 0; z-index: 20; background: rgba(9,9,13,0.92); backdrop-filter: blur(10px); border-bottom: 1px solid var(--border); padding: 14px 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .brand { font-size: 18px; font-weight: 800; letter-spacing: -0.02em; }
  .brand span { color: var(--yellow); }
  main { max-width: 720px; margin: 0 auto; padding: 16px; display: flex; flex-direction: column; gap: 14px; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 16px; }
  .card-accent { background: linear-gradient(135deg, #1d1530, #111118 65%, #1e1b10); border-color: #3a2b5c; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .muted { color: var(--muted); font-size: 13px; line-height: 1.45; }
  .small { color: var(--muted); font-size: 12px; }
  h1, h2, h3 { letter-spacing: -0.02em; line-height: 1.25; }
  h2 { font-size: 18px; font-weight: 700; }
  h3 { font-size: 15px; font-weight: 700; }
  .btn { min-height: 42px; padding: 0 14px; border-radius: 11px; border: 1px solid var(--border); background: var(--raised); color: var(--ink); font-size: 13px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; transition: opacity 0.15s, transform 0.1s; }
  .btn:active { transform: scale(0.98); }
  .btn-primary { background: var(--yellow); color: #09090d; border-color: var(--yellow); font-weight: 700; }
  .btn-purple { background: #221836; border-color: rgba(124,58,237,0.55); color: var(--ink); }
  .btn-sm { min-height: 34px; padding: 0 11px; font-size: 12px; border-radius: 9px; }
  input, textarea, select { width: 100%; min-height: 42px; border-radius: 11px; border: 1px solid var(--border); background: var(--bg); color: var(--ink); padding: 9px 12px; font-size: 14px; outline: none; font-family: inherit; }
  input:focus, textarea:focus, select:focus { border-color: var(--purple); }
  textarea { min-height: 76px; resize: vertical; }
  .tabs-bar { position: fixed; bottom: 0; left: 0; right: 0; z-index: 30; height: 64px; background: rgba(17,17,24,0.96); backdrop-filter: blur(12px); border-top: 1px solid var(--border); display: flex; align-items: center; justify-content: space-around; padding: 0 6px; }
  .tab-btn { flex: 1; height: 100%; background: transparent; border: none; color: var(--muted); font-size: 11px; font-weight: 600; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; cursor: pointer; }
  .tab-btn.active { color: var(--yellow); }
  .view { display: none; flex-direction: column; gap: 14px; }
  .view.active { display: flex; }
  .seg { display: inline-flex; gap: 6px; flex-wrap: wrap; }
  .seg button { min-height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid var(--border); background: var(--surface); color: var(--muted); font-size: 12px; font-weight: 600; cursor: pointer; }
  .seg button.active { background: #221836; border-color: var(--purple); color: var(--ink); }
  .bar-bg { height: 8px; border-radius: 99px; background: #222230; overflow: hidden; }
  .bar-fill { height: 100%; background: linear-gradient(90deg, var(--purple), var(--yellow)); border-radius: 99px; }
  .toast { position: fixed; top: 68px; left: 50%; transform: translateX(-50%); z-index: 50; background: #1d1530; border: 1px solid var(--yellow); color: var(--ink); font-size: 12px; font-weight: 600; padding: 8px 14px; border-radius: 10px; box-shadow: 0 8px 24px rgba(0,0,0,0.45); display: none; white-space: nowrap; }
  .toast.show { display: block; }
  .list-item { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--border); }
  .list-item:last-child { border-bottom: none; padding-bottom: 0; }
  .avatar { width: 38px; height: 38px; border-radius: 11px; background: #221836; border: 1px solid rgba(124,58,237,0.4); color: var(--yellow); font-weight: 800; font-size: 14px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .price { font-variant-numeric: tabular-nums; font-weight: 800; }
  .pos { color: var(--yellow); }
  .neg { color: #fda4af; }
  label { display: block; font-size: 12px; color: var(--muted); margin-bottom: 5px; font-weight: 600; }
  .field { margin-bottom: 12px; }
  .faq-body { display: none; margin-top: 8px; color: var(--muted); font-size: 13px; line-height: 1.5; }
  .faq-item.open .faq-body { display: block; }
</style>
</head>
<body>
<header>
  <div class="brand">${safeTitle}</div>
  <span class="small" id="header-meta">Interactive App</span>
</header>
<div id="toast" class="toast" role="status"></div>
<main>
${bodyContent}
</main>
<script>
(function(){
  function toast(msg){
    var el=document.getElementById('toast');
    if(!el)return;
    el.textContent=msg;
    el.classList.add('show');
    clearTimeout(window.__t);
    window.__t=setTimeout(function(){el.classList.remove('show');},2200);
  }
  window.appToast=toast;
  window.switchTab=function(id){
    document.querySelectorAll('.view').forEach(function(v){v.classList.toggle('active',v.id==='view-'+id);});
    document.querySelectorAll('.tab-btn').forEach(function(b){b.classList.toggle('active',b.dataset.tab===id);});
    window.scrollTo({top:0,behavior:'smooth'});
  };
  window.loadState=function(k,d){try{var r=localStorage.getItem(k);return r?JSON.parse(r):d;}catch(e){return d;}};
  window.saveState=function(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}};
  ${scriptContent}
})();
</script>
</body>
</html>`;
}

function buildFootballHtml(title: string): string {
  const safeTitle = escapeHtml(title);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle}</title>
<style>
  :root {
    --bg: #09090d;
    --surface: #111118;
    --raised: #181822;
    --border: #262634;
    --ink: #f4f3f8;
    --muted: #a6a3b8;
    --dim: #78748c;
    --purple: #7c3aed;
    --purple-soft: #a78bfa;
    --yellow: #facc15;
    --danger: #f43f5e;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    background: var(--bg);
    color: var(--ink);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    min-height: 100%;
    -webkit-font-smoothing: antialiased;
  }
  body {
    padding-bottom: 32px;
  }
  header {
    position: sticky;
    top: 0;
    z-index: 20;
    background: rgba(9, 9, 13, 0.94);
    backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--border);
  }
  .header-inner {
    max-width: 780px;
    margin: 0 auto;
    padding: 12px 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .brand-wrap {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .brand {
    font-size: 17px;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meta {
    font-size: 11px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .btn {
    min-height: 38px;
    padding: 0 13px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--raised);
    color: var(--ink);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    white-space: nowrap;
    transition: border-color 0.15s, background 0.15s, transform 0.1s;
  }
  .btn:hover { border-color: var(--purple); }
  .btn:active { transform: scale(0.98); }
  .btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .btn-primary {
    background: var(--yellow);
    color: #09090d;
    border-color: var(--yellow);
    font-weight: 700;
  }
  .btn-primary:hover { background: #fde047; border-color: #fde047; }
  .leagues-wrap {
    border-top: 1px solid var(--border);
    background: #0d0d14;
  }
  .leagues {
    max-width: 780px;
    margin: 0 auto;
    padding: 10px 16px;
    display: flex;
    gap: 8px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .leagues::-webkit-scrollbar { display: none; }
  .league-btn {
    min-height: 36px;
    padding: 0 13px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--muted);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
    transition: all 0.15s;
  }
  .league-btn:hover { color: var(--ink); border-color: rgba(124, 58, 237, 0.55); }
  .league-btn.active {
    background: var(--yellow);
    border-color: var(--yellow);
    color: #09090d;
    font-weight: 700;
  }
  main {
    max-width: 780px;
    margin: 0 auto;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .section-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .section-title {
    font-size: 16px;
    font-weight: 700;
    letter-spacing: -0.015em;
  }
  .refresh-meta {
    font-size: 12px;
    color: var(--dim);
    font-variant-numeric: tabular-nums;
  }
  .matches {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .match-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .match-card.live {
    border-color: rgba(250, 204, 21, 0.55);
    background: linear-gradient(135deg, #171422, var(--surface) 60%);
  }
  .match-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 11px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .status-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 700;
    background: #1a1a26;
    color: var(--muted);
  }
  .status-badge.in {
    background: rgba(250, 204, 21, 0.14);
    color: var(--yellow);
  }
  .status-badge.in .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--yellow);
    animation: pulse 1.4s ease-in-out infinite;
  }
  .status-badge.post {
    background: rgba(124, 58, 237, 0.18);
    color: var(--purple-soft);
  }
  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.85); }
  }
  .teams {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .team-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .team-info {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1;
  }
  .team-logo {
    width: 24px;
    height: 24px;
    object-fit: contain;
    flex-shrink: 0;
  }
  .team-name {
    font-size: 14px;
    font-weight: 600;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .team-row.winner .team-name {
    color: #ffffff;
    font-weight: 700;
  }
  .team-row.winner .score {
    color: var(--yellow);
  }
  .score {
    font-size: 18px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    min-width: 24px;
    text-align: right;
    color: var(--ink);
  }
  .score.pre {
    color: var(--dim);
    font-weight: 600;
  }
  .state-box {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 28px 20px;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }
  .state-box.error {
    border-color: rgba(244, 63, 94, 0.45);
    background: rgba(244, 63, 94, 0.08);
  }
  .state-box.error p {
    color: #fecdd3;
  }
  .state-box p {
    font-size: 14px;
    color: var(--muted);
    line-height: 1.5;
    max-width: 420px;
  }
  .spinner {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 2.5px solid #2a2a3a;
    border-top-color: var(--yellow);
    animation: spin 0.7s linear infinite;
  }
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
</style>
</head>
<body>
<header>
  <div class="header-inner">
    <div class="brand-wrap">
      <div class="brand">${safeTitle}</div>
      <div class="meta" id="sync-meta">ESPN live scoreboard · Auto-refresh 60s</div>
    </div>
    <button type="button" class="btn" id="refresh-btn">Refresh</button>
  </div>
  <div class="leagues-wrap">
    <nav class="leagues" id="league-bar" aria-label="Leagues"></nav>
  </div>
</header>

<main>
  <div class="section-bar" id="section-bar">
    <h1 class="section-title" id="league-title">Premier League</h1>
    <span class="refresh-meta" id="match-count"></span>
  </div>
  <div id="content" aria-live="polite"></div>
</main>

<script>
(function () {
  var BASE_URL = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
  var AUTO_REFRESH_MS = 60000;
  var FETCH_TIMEOUT_MS = 12000;

  var LEAGUES = [
    { code: 'eng.1', label: 'Premier League' },
    { code: 'esp.1', label: 'LaLiga' },
    { code: 'ger.1', label: 'Bundesliga' },
    { code: 'ita.1', label: 'Serie A' },
    { code: 'fra.1', label: 'Ligue 1' },
    { code: 'uefa.champions', label: 'Champions League' }
  ];

  var activeCode = 'eng.1';
  var activeController = null;
  var refreshTimer = null;
  var countdownTimer = null;
  var nextRefreshAt = 0;

  var leagueBar = document.getElementById('league-bar');
  var leagueTitle = document.getElementById('league-title');
  var matchCount = document.getElementById('match-count');
  var syncMeta = document.getElementById('sync-meta');
  var contentEl = document.getElementById('content');
  var refreshBtn = document.getElementById('refresh-btn');
  var sectionBar = document.getElementById('section-bar');

  function getLeagueLabel(code) {
    for (var i = 0; i < LEAGUES.length; i++) {
      if (LEAGUES[i].code === code) return LEAGUES[i].label;
    }
    return code;
  }

  function safeHttpsUrl(url) {
    return typeof url === 'string' && url.trim().toLowerCase().indexOf('https://') === 0 ? url.trim() : '';
  }

  function formatMatchDate(iso) {
    if (!iso) return 'Date TBD';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return 'Date TBD';
    try {
      return new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }).format(d);
    } catch (e) {
      return d.toLocaleString();
    }
  }

  function formatUpdatedTime(d) {
    try {
      return new Intl.DateTimeFormat(undefined, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }).format(d);
    } catch (e) {
      return d.toLocaleTimeString();
    }
  }

  function clearNode(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function renderLeagueButtons() {
    clearNode(leagueBar);
    LEAGUES.forEach(function (league) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'league-btn' + (league.code === activeCode ? ' active' : '');
      btn.setAttribute('aria-pressed', league.code === activeCode ? 'true' : 'false');
      btn.dataset.code = league.code;
      btn.textContent = league.label;
      btn.addEventListener('click', function () {
        if (activeCode === league.code) return;
        activeCode = league.code;
        renderLeagueButtons();
        leagueTitle.textContent = league.label;
        fetchScoreboard(true);
      });
      leagueBar.appendChild(btn);
    });
  }

  function showLoading() {
    sectionBar.style.display = 'flex';
    matchCount.textContent = 'Loading...';
    clearNode(contentEl);
    var box = document.createElement('div');
    box.className = 'state-box';
    var spinner = document.createElement('div');
    spinner.className = 'spinner';
    spinner.setAttribute('aria-hidden', 'true');
    var p = document.createElement('p');
    p.textContent = 'Fetching live scores from ESPN...';
    box.appendChild(spinner);
    box.appendChild(p);
    contentEl.appendChild(box);
  }

  function showError(message) {
    sectionBar.style.display = 'none';
    matchCount.textContent = '';
    clearNode(contentEl);
    var box = document.createElement('div');
    box.className = 'state-box error';
    box.setAttribute('role', 'alert');

    var p = document.createElement('p');
    p.textContent = message;

    var retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'btn btn-primary';
    retryBtn.textContent = 'Retry';
    retryBtn.addEventListener('click', function () {
      fetchScoreboard(true);
    });

    box.appendChild(p);
    box.appendChild(retryBtn);
    contentEl.appendChild(box);
  }

  function showEmpty(leagueName) {
    sectionBar.style.display = 'flex';
    matchCount.textContent = '0 matches';
    clearNode(contentEl);
    var box = document.createElement('div');
    box.className = 'state-box';
    var p = document.createElement('p');
    p.textContent = 'No matches returned by ESPN right now for ' + leagueName + '.';
    var retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'btn';
    retryBtn.textContent = 'Refresh';
    retryBtn.addEventListener('click', function () {
      fetchScoreboard(true);
    });
    box.appendChild(p);
    box.appendChild(retryBtn);
    contentEl.appendChild(box);
  }

  function renderTeamRow(competitor, state, isWinner) {
    var row = document.createElement('div');
    row.className = 'team-row' + (isWinner ? ' winner' : '');

    var info = document.createElement('div');
    info.className = 'team-info';

    var team = competitor && competitor.team ? competitor.team : {};
    var logoUrl = safeHttpsUrl(team.logo);
    if (logoUrl) {
      var img = document.createElement('img');
      img.className = 'team-logo';
      img.src = logoUrl;
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', function () {
        img.style.display = 'none';
      });
      info.appendChild(img);
    }

    var nameEl = document.createElement('span');
    nameEl.className = 'team-name';
    nameEl.textContent = team.displayName || team.shortDisplayName || team.name || 'Team';
    info.appendChild(nameEl);

    var scoreEl = document.createElement('span');
    var rawScore = competitor ? competitor.score : '';
    var hasScore = rawScore !== undefined && rawScore !== null && String(rawScore) !== '';
    if (state === 'pre') {
      scoreEl.className = 'score pre';
      scoreEl.textContent = '—';
    } else {
      scoreEl.className = 'score';
      scoreEl.textContent = hasScore ? String(rawScore) : '—';
    }

    row.appendChild(info);
    row.appendChild(scoreEl);
    return row;
  }

  function renderMatches(data) {
    var apiLeagueName =
      data &&
      Array.isArray(data.leagues) &&
      data.leagues[0] &&
      data.leagues[0].name
        ? data.leagues[0].name
        : getLeagueLabel(activeCode);

    leagueTitle.textContent = apiLeagueName;

    var events = data && Array.isArray(data.events) ? data.events : [];
    if (events.length === 0) {
      showEmpty(apiLeagueName);
      return;
    }

    sectionBar.style.display = 'flex';
    matchCount.textContent = events.length + (events.length === 1 ? ' match' : ' matches');
    clearNode(contentEl);

    var list = document.createElement('div');
    list.className = 'matches';

    events.forEach(function (ev) {
      var comp = ev && Array.isArray(ev.competitions) ? ev.competitions[0] : null;
      var competitors = comp && Array.isArray(comp.competitors) ? comp.competitors : [];
      var home = null;
      var away = null;
      competitors.forEach(function (c) {
        if (c && c.homeAway === 'home') home = c;
        else if (c && c.homeAway === 'away') away = c;
      });
      if (!home && competitors[0]) home = competitors[0];
      if (!away && competitors[1]) away = competitors[1];

      var statusObj = (ev && ev.status) || (comp && comp.status) || {};
      var statusType = statusObj.type || {};
      var state = statusType.state || 'pre';
      var clock = statusObj.displayClock ? String(statusObj.displayClock) : '';
      var shortDetail = statusType.shortDetail || statusType.detail || statusType.description || '';

      var card = document.createElement('article');
      card.className = 'match-card' + (state === 'in' ? ' live' : '');

      var top = document.createElement('div');
      top.className = 'match-top';

      var badge = document.createElement('span');
      badge.className = 'status-badge ' + state;
      if (state === 'in') {
        var dot = document.createElement('span');
        dot.className = 'dot';
        dot.setAttribute('aria-hidden', 'true');
        badge.appendChild(dot);
        var label = 'LIVE';
        if (clock && clock !== '0:00' && clock !== "0'00") {
          label = 'LIVE · ' + clock;
        } else if (shortDetail) {
          label = 'LIVE · ' + shortDetail;
        }
        badge.appendChild(document.createTextNode(label));
      } else if (state === 'post') {
        badge.textContent = shortDetail || 'FT';
      } else {
        badge.textContent = shortDetail || 'Scheduled';
      }

      var dateEl = document.createElement('span');
      dateEl.textContent = formatMatchDate((ev && ev.date) || (comp && comp.date));

      top.appendChild(badge);
      top.appendChild(dateEl);

      var teamsWrap = document.createElement('div');
      teamsWrap.className = 'teams';

      var homeWinner = Boolean(home && home.winner);
      var awayWinner = Boolean(away && away.winner);
      if (home) teamsWrap.appendChild(renderTeamRow(home, state, homeWinner));
      if (away) teamsWrap.appendChild(renderTeamRow(away, state, awayWinner));

      card.appendChild(top);
      card.appendChild(teamsWrap);
      list.appendChild(card);
    });

    contentEl.appendChild(list);
  }

  function scheduleAutoRefresh() {
    if (refreshTimer) clearInterval(refreshTimer);
    if (countdownTimer) clearInterval(countdownTimer);
    nextRefreshAt = Date.now() + AUTO_REFRESH_MS;
    refreshTimer = setInterval(function () {
      fetchScoreboard(false);
    }, AUTO_REFRESH_MS);
    countdownTimer = setInterval(function () {
      var remaining = Math.max(0, Math.ceil((nextRefreshAt - Date.now()) / 1000));
      var base = syncMeta.dataset.updated || '';
      syncMeta.textContent = base
        ? 'Updated ' + base + ' · Next refresh ' + remaining + 's'
        : 'ESPN live scoreboard · Refresh in ' + remaining + 's';
    }, 1000);
  }

  function fetchScoreboard(showSpinner) {
    if (activeController) {
      activeController.abort();
    }
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    activeController = controller;

    var timedOut = false;
    var timeoutId = controller
      ? setTimeout(function () {
          timedOut = true;
          controller.abort();
        }, FETCH_TIMEOUT_MS)
      : null;

    var codeAtRequest = activeCode;
    refreshBtn.disabled = true;
    if (showSpinner) showLoading();

    var url = BASE_URL + encodeURIComponent(codeAtRequest) + '/scoreboard';

    fetch(url, controller ? { signal: controller.signal } : undefined)
      .then(function (res) {
        if (!res.ok) {
          throw new Error('Could not load scores from ESPN (HTTP ' + res.status + ').');
        }
        return res.json();
      })
      .then(function (json) {
        if (codeAtRequest !== activeCode) return;
        if (!json || typeof json !== 'object' || !Array.isArray(json.events)) {
          throw new Error('Received unexpected scoreboard data from ESPN.');
        }
        var nowStr = formatUpdatedTime(new Date());
        syncMeta.dataset.updated = nowStr;
        syncMeta.textContent = 'Updated ' + nowStr + ' · Next refresh 60s';
        renderMatches(json);
        scheduleAutoRefresh();
      })
      .catch(function (err) {
        if (controller && controller.signal.aborted && !timedOut) return;
        if (codeAtRequest !== activeCode) return;
        var msg = timedOut
          ? 'Request to ESPN timed out. Check your connection and try again.'
          : err && err.message
            ? err.message
            : 'Unable to fetch live scores from ESPN right now.';
        showError(msg);
        scheduleAutoRefresh();
      })
      .finally(function () {
        if (timeoutId) clearTimeout(timeoutId);
        if (activeController === controller) {
          activeController = null;
          refreshBtn.disabled = false;
        }
      });
  }

  refreshBtn.addEventListener('click', function () {
    fetchScoreboard(true);
  });

  window.addEventListener('beforeunload', function () {
    if (refreshTimer) clearInterval(refreshTimer);
    if (countdownTimer) clearInterval(countdownTimer);
    if (activeController) activeController.abort();
  });

  renderLeagueButtons();
  fetchScoreboard(true);
})();
</script>
</body>
</html>`;
}

function buildWalletHtml(title: string, safePrompt: string): string {
  const body = `
  <section id="view-home" class="view active">
    <div class="card card-accent">
      <div class="row">
        <span class="small">Total Balance</span>
        <button class="btn btn-sm" id="toggle-bal" type="button">Hide</button>
      </div>
      <div id="balance-display" style="font-size:32px;font-weight:800;margin:8px 0 14px;" class="price">$14,820.50</div>
      <div class="grid-3">
        <button class="btn btn-primary" type="button" onclick="switchTab('send')">Send</button>
        <button class="btn btn-purple" type="button" id="topup-btn">Top Up</button>
        <button class="btn" type="button" onclick="switchTab('cards')">Cards</button>
      </div>
    </div>
    <div class="card">
      <div class="row" style="margin-bottom:8px;"><h3>Recent Activity</h3><button class="btn btn-sm" type="button" onclick="switchTab('history')">All</button></div>
      <div id="home-tx"></div>
    </div>
  </section>
  <section id="view-cards" class="view">
    <div class="card card-accent">
      <div class="row"><span class="small">Virtual Debit Card</span><span id="card-status" class="small pos">Active</span></div>
      <div style="font-family:monospace;font-size:20px;letter-spacing:0.12em;margin:18px 0 10px;" id="card-num">4820 •••• •••• 9142</div>
      <div class="row"><span class="small">Exp 09/29</span><span class="small" id="card-cvv">CVV •••</span></div>
    </div>
    <div class="grid-2">
      <button class="btn btn-primary" type="button" id="freeze-btn">Freeze Card</button>
      <button class="btn" type="button" id="cvv-btn">Reveal CVV</button>
    </div>
  </section>
  <section id="view-send" class="view">
    <form id="send-form" class="card">
      <h2 style="margin-bottom:12px;">Send Money</h2>
      <div class="field"><label for="recipient">Recipient</label><input id="recipient" required placeholder="e.g. Jordan Rivera" /></div>
      <div class="field"><label for="amount">Amount (USD)</label><input id="amount" type="number" step="0.01" min="1" required placeholder="50.00" /></div>
      <div class="field"><label for="note">Note</label><input id="note" placeholder="Dinner split" /></div>
      <button class="btn btn-primary" style="width:100%;" type="submit">Send Now</button>
    </form>
  </section>
  <section id="view-goals" class="view">
    <div class="card"><div class="row" style="margin-bottom:8px;"><h3>Savings Goals</h3><button class="btn btn-sm btn-primary" id="add-goal-fund" type="button">+ $100</button></div><div id="goals-list"></div></div>
    <div class="card"><span class="small">Built from prompt</span><p class="muted" style="margin-top:4px;">${safePrompt}</p></div>
  </section>
  <section id="view-history" class="view">
    <div class="card">
      <div class="seg" style="margin-bottom:10px;">
        <button type="button" class="active" data-filter="all">All</button>
        <button type="button" data-filter="in">Incoming</button>
        <button type="button" data-filter="out">Outgoing</button>
      </div>
      <div id="all-tx"></div>
    </div>
  </section>
  <nav class="tabs-bar">
    <button class="tab-btn active" data-tab="home" onclick="switchTab('home')">Home</button>
    <button class="tab-btn" data-tab="cards" onclick="switchTab('cards')">Cards</button>
    <button class="tab-btn" data-tab="send" onclick="switchTab('send')">Send</button>
    <button class="tab-btn" data-tab="goals" onclick="switchTab('goals')">Goals</button>
    <button class="tab-btn" data-tab="history" onclick="switchTab('history')">History</button>
  </nav>`;
  const script = `
  var state = loadState('rambu_wallet_v1', {
    balance: 14820.5,
    hidden: false,
    frozen: false,
    showCvv: false,
    tx: [
      { id: 1, title: 'Client Retainer', cat: 'in', amount: 2400.00, date: 'Today' },
      { id: 2, title: 'Cloud Hosting', cat: 'out', amount: 48.00, date: 'Yesterday' },
      { id: 3, title: 'Studio Coffee', cat: 'out', amount: 14.50, date: '2d ago' }
    ],
    goals: [
      { name: 'Emergency Reserve', current: 6400, target: 10000 },
      { name: 'Studio Gear', current: 1850, target: 3000 }
    ]
  });
  var txFilter = 'all';
  function fmt(n){ return '$' + n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
  function render(){
    document.getElementById('balance-display').textContent = state.hidden ? '••••••' : fmt(state.balance);
    document.getElementById('toggle-bal').textContent = state.hidden ? 'Show' : 'Hide';
    document.getElementById('card-status').textContent = state.frozen ? 'Frozen' : 'Active';
    document.getElementById('freeze-btn').textContent = state.frozen ? 'Unfreeze Card' : 'Freeze Card';
    document.getElementById('card-cvv').textContent = state.showCvv ? 'CVV 742' : 'CVV •••';
    document.getElementById('cvv-btn').textContent = state.showCvv ? 'Hide CVV' : 'Reveal CVV';
    var renderList = function(items){
      return items.map(function(t){
        var cls = t.cat === 'in' ? 'pos' : 'neg';
        var sign = t.cat === 'in' ? '+' : '-';
        return '<div class="list-item"><div><strong>'+t.title+'</strong><div class="small">'+t.date+'</div></div><div class="price '+cls+'">'+sign+fmt(t.amount)+'</div></div>';
      }).join('');
    };
    document.getElementById('home-tx').innerHTML = renderList(state.tx.slice(0,3));
    var filtered = txFilter === 'all' ? state.tx : state.tx.filter(function(x){return x.cat === txFilter;});
    document.getElementById('all-tx').innerHTML = filtered.length ? renderList(filtered) : '<p class="muted">No matching transactions.</p>';
    document.getElementById('goals-list').innerHTML = state.goals.map(function(g){
      var pct = Math.min(100, Math.round((g.current/g.target)*100));
      return '<div style="margin-bottom:14px;"><div class="row" style="margin-bottom:5px;"><strong>'+g.name+'</strong><span class="small">'+fmt(g.current)+' / '+fmt(g.target)+'</span></div><div class="bar-bg"><div class="bar-fill" style="width:'+pct+'%"></div></div></div>';
    }).join('');
    saveState('rambu_wallet_v1', state);
  }
  document.getElementById('toggle-bal').onclick = function(){ state.hidden = !state.hidden; render(); };
  document.getElementById('freeze-btn').onclick = function(){ state.frozen = !state.frozen; toast(state.frozen ? 'Card frozen' : 'Card active'); render(); };
  document.getElementById('cvv-btn').onclick = function(){ state.showCvv = !state.showCvv; render(); };
  document.getElementById('topup-btn').onclick = function(){ state.balance += 250; state.tx.unshift({id:Date.now(),title:'Instant Top Up',cat:'in',amount:250,date:'Just now'}); toast('Added $250.00'); render(); };
  document.getElementById('add-goal-fund').onclick = function(){ state.goals[0].current = Math.min(state.goals[0].target, state.goals[0].current + 100); toast('Added $100 to goal'); render(); };
  document.getElementById('send-form').onsubmit = function(e){
    e.preventDefault();
    var rec = document.getElementById('recipient').value.trim();
    var amt = parseFloat(document.getElementById('amount').value);
    if(!rec || isNaN(amt) || amt <= 0){ toast('Enter valid details'); return; }
    if(amt > state.balance){ toast('Insufficient balance'); return; }
    state.balance -= amt;
    state.tx.unshift({id:Date.now(),title:rec,cat:'out',amount:amt,date:'Just now'});
    e.target.reset();
    toast('Sent ' + fmt(amt));
    render();
    switchTab('home');
  };
  document.querySelectorAll('[data-filter]').forEach(function(b){
    b.onclick = function(){
      txFilter = b.dataset.filter;
      document.querySelectorAll('[data-filter]').forEach(function(x){x.classList.toggle('active', x===b);});
      render();
    };
  });
  render();`;
  return baseDocument(title, body, script);
}

function buildSocialHtml(title: string, safePrompt: string): string {
  const body = `
  <section id="view-feed" class="view active">
    <div id="auth-banner" class="card card-accent" style="margin-bottom:12px;">
      <div class="row">
        <div>
          <strong id="auth-banner-title">Sign in to view &amp; publish posts</strong>
          <div id="auth-banner-sub" class="small">Google &amp; Email login synced to Firestore</div>
        </div>
        <button id="auth-banner-btn" class="btn btn-primary" type="button" onclick="openCloudAuth()">Sign In</button>
      </div>
    </div>
    <div id="feed-list"></div>
  </section>
  <section id="view-create" class="view">
    <form id="post-form" class="card">
      <h2 style="margin-bottom:10px;">Create Post</h2>
      <div class="field"><label for="post-tag">Topic</label><select id="post-tag"><option>General</option><option>Design</option><option>Build</option><option>Launch</option></select></div>
      <div class="field"><label for="post-text">What are you sharing?</label><textarea id="post-text" required maxlength="4000" placeholder="Share an update saved live to Firestore..."></textarea></div>
      <div class="field"><label for="post-file">Attach photo (Firebase Storage, optional)</label><input id="post-file" type="file" accept="image/*" /></div>
      <button id="post-submit-btn" class="btn btn-primary" style="width:100%;" type="submit">Publish Post to Firestore</button>
    </form>
  </section>
  <section id="view-explore" class="view">
    <div class="card">
      <input id="explore-search" placeholder="Search live posts..." style="margin-bottom:10px;" />
      <div id="explore-list"></div>
    </div>
  </section>
  <section id="view-live" class="view">
    <div id="live-room-card" class="card" style="display:none;padding:12px;">
      <div class="row" style="margin-bottom:8px;">
        <div style="min-width:0;">
          <strong id="live-room-title">Live Room</strong>
          <div id="live-room-meta" class="small">Connecting...</div>
        </div>
        <span style="display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;background:#e11d48;color:#fff;font-size:11px;font-weight:800;">LIVE</span>
      </div>
      <div id="live-player-box" style="position:relative;width:100%;aspect-ratio:16/9;background:#09090d;border-radius:11px;overflow:hidden;border:1px solid #262634;">
        <video id="rambu-social-live-video" playsinline autoplay controls style="width:100%;height:100%;object-fit:cover;display:block;background:#09090d;"></video>
        <div id="live-player-status" style="position:absolute;top:10px;right:10px;padding:4px 10px;border-radius:999px;background:rgba(9,9,13,0.82);border:1px solid rgba(255,255,255,0.16);color:#f4f3f8;font-size:11px;font-weight:600;pointer-events:none;">Ready</div>
        <button id="live-unmute-btn" type="button" style="display:none;position:absolute;left:50%;bottom:14px;transform:translateX(-50%);padding:8px 14px;border-radius:999px;border:1px solid rgba(255,255,255,0.28);background:rgba(9,9,13,0.9);color:#facc15;font-size:12px;font-weight:700;cursor:pointer;">Tap to Unmute / Play</button>
      </div>
      <div id="live-host-controls" class="row" style="margin-top:10px;flex-wrap:wrap;justify-content:flex-start;display:none;">
        <button id="live-mute-btn" class="btn btn-sm" type="button" onclick="socialToggleMute()">Mute</button>
        <button id="live-cam-btn" class="btn btn-sm" type="button" onclick="socialToggleCam()">Camera Off</button>
        <button id="live-end-btn" class="btn btn-sm" type="button" style="background:#e11d48;border-color:#e11d48;color:#fff;margin-left:auto;" onclick="socialEndLive()">End Live</button>
      </div>
      <div id="live-viewer-controls" class="row" style="margin-top:10px;flex-wrap:wrap;justify-content:flex-start;display:none;">
        <button id="live-reconnect-btn" class="btn btn-sm" type="button" onclick="socialReconnectLive()">Reconnect</button>
        <button id="live-leave-btn" class="btn btn-sm" type="button" style="margin-left:auto;" onclick="socialLeaveLive()">Leave Live</button>
      </div>
    </div>
    <form id="go-live-form" class="card">
      <h2 style="margin-bottom:8px;">Go Live (WebRTC)</h2>
      <p class="small" style="margin-bottom:10px;">Broadcast straight from your camera to viewers on any phone using Firestore signaling.</p>
      <div class="field"><label for="live-title">Stream title</label><input id="live-title" maxlength="120" placeholder="What are you streaming?" required /></div>
      <div class="field"><label for="live-category">Category</label><select id="live-category"><option>General</option><option>Music</option><option>Sports</option><option>Gaming</option><option>Q&amp;A</option></select></div>
      <button id="go-live-btn" class="btn btn-primary" style="width:100%;" type="submit">Go Live Now</button>
    </form>
    <div class="card">
      <h3 style="margin-bottom:8px;">Active Live Streams</h3>
      <div id="active-lives-list"><p class="muted">Sign in to discover live streams.</p></div>
    </div>
  </section>
  <section id="view-profile" class="view">
    <div class="card card-accent">
      <div class="row" style="justify-content:flex-start;">
        <div class="avatar" id="profile-avatar">?</div>
        <div><h3 id="profile-name">Guest</h3><p id="profile-sub" class="small">Not signed in</p></div>
      </div>
      <p class="muted" style="margin-top:10px;">${safePrompt}</p>
      <div class="row" style="margin-top:12px;">
        <button id="profile-auth-btn" class="btn btn-primary" type="button" onclick="openCloudAuth()">Sign In / Account</button>
        <button id="profile-out-btn" class="btn" type="button" style="display:none;" onclick="doSignOut()">Sign Out</button>
      </div>
    </div>
    <div class="card"><h3 style="margin-bottom:8px;">My Posts</h3><div id="my-posts-list"></div></div>
  </section>
  <nav class="tabs-bar">
    <button class="tab-btn active" data-tab="feed" onclick="switchTab('feed')">Feed</button>
    <button class="tab-btn" data-tab="explore" onclick="switchTab('explore')">Explore</button>
    <button class="tab-btn" data-tab="live" onclick="switchTab('live')">Live</button>
    <button class="tab-btn" data-tab="create" onclick="switchTab('create')">Create</button>
    <button class="tab-btn" data-tab="profile" onclick="switchTab('profile')">Profile</button>
  </nav>`;
  const script = `
  var cloudUser = null;
  var posts = [];
  var feedErr = null;
  function esc(v){
    return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function fmtAgo(ts){
    var ms = ts && typeof ts.toMillis === 'function' ? ts.toMillis() : (ts && ts.seconds ? ts.seconds * 1000 : Date.now());
    var s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if(s < 60) return 'just now';
    if(s < 3600) return Math.floor(s/60) + 'm ago';
    if(s < 86400) return Math.floor(s/3600) + 'h ago';
    return Math.floor(s/86400) + 'd ago';
  }
  window.openCloudAuth = function(){
    if(window.RAMBU_FIREBASE) window.RAMBU_FIREBASE.openModal(cloudUser ? 'data' : 'auth');
  };
  window.doSignOut = async function(){
    if(window.RAMBU_FIREBASE){ await window.RAMBU_FIREBASE.signOut(); toast('Signed out'); }
  };
  window.deleteCloudPost = async function(id){
    if(!window.RAMBU_FIREBASE) return;
    try { await window.RAMBU_FIREBASE.deleteItem(id); toast('Post deleted'); }
    catch(e){ toast(e && e.message ? e.message : 'Delete failed'); }
  };
  function postCardHtml(p){
    var author = esc(p.author_name || 'Member');
    var topic = esc(p.title || 'Post');
    var body = esc(p.body || '');
    var img = (p.media_url && String(p.media_url).indexOf('https://') === 0)
      ? '<img src="'+esc(p.media_url)+'" alt="'+topic+'" style="width:100%;max-height:260px;object-fit:cover;border-radius:10px;margin-bottom:10px;border:1px solid #262634;" />'
      : '';
    var canDel = cloudUser && p.user_id === cloudUser.uid;
    var delBtn = canDel
      ? '<button type="button" class="btn" style="padding:6px 10px;font-size:11px;color:#fda4af;border-color:rgba(244,63,94,0.4);" onclick="deleteCloudPost(\\''+esc(p.id)+'\\')">Delete</button>'
      : '';
    return '<div class="card" style="margin-bottom:12px;"><div class="row" style="margin-bottom:8px;"><div class="row" style="justify-content:flex-start;"><div class="avatar">'+author.slice(0,2).toUpperCase()+'</div><div><strong>'+author+'</strong><div class="small">'+topic+' · '+fmtAgo(p.created_at)+'</div></div></div>'+delBtn+'</div>'+img+'<p style="font-size:14px;line-height:1.5;white-space:pre-wrap;word-break:break-word;">'+body+'</p></div>';
  }
  function render(){
    var bTitle = document.getElementById('auth-banner-title');
    var bSub = document.getElementById('auth-banner-sub');
    var bBtn = document.getElementById('auth-banner-btn');
    var pAvatar = document.getElementById('profile-avatar');
    var pName = document.getElementById('profile-name');
    var pSub = document.getElementById('profile-sub');
    var pOut = document.getElementById('profile-out-btn');
    if(cloudUser){
      var dn = String(cloudUser.displayName || '').trim() || (String(cloudUser.email || '').split('@')[0] || 'Member');
      bTitle.textContent = dn;
      bSub.textContent = 'Live Firestore feed synced (' + posts.length + ')';
      bBtn.textContent = 'Cloud Panel';
      pAvatar.textContent = dn.slice(0,2).toUpperCase();
      pName.textContent = dn;
      pSub.textContent = cloudUser.email || 'Signed in with Firebase';
      pOut.style.display = 'inline-flex';
    } else {
      bTitle.textContent = 'Sign in to view & publish posts';
      bSub.textContent = 'Google & Email login synced to Firestore';
      bBtn.textContent = 'Sign In';
      pAvatar.textContent = '?';
      pName.textContent = 'Guest';
      pSub.textContent = 'Sign in to save posts permanently';
      pOut.style.display = 'none';
    }
    var feedEl = document.getElementById('feed-list');
    if(!cloudUser){
      feedEl.innerHTML = '<div class="card"><p class="muted">Sign in with Google or Email to load the live Firestore feed and share posts that persist after refresh.</p></div>';
    } else if(feedErr){
      feedEl.innerHTML = '<div class="card"><p class="muted" style="color:#fda4af;">'+esc(feedErr)+'</p></div>';
    } else if(!posts.length){
      feedEl.innerHTML = '<div class="card"><p class="muted">No posts in Firestore yet. Open the Create tab to publish the first post.</p></div>';
    } else {
      feedEl.innerHTML = posts.map(postCardHtml).join('');
    }
    var q = (document.getElementById('explore-search').value || '').toLowerCase();
    var filtered = posts.filter(function(p){
      return !q || String(p.body||'').toLowerCase().includes(q) || String(p.title||'').toLowerCase().includes(q) || String(p.author_name||'').toLowerCase().includes(q);
    });
    document.getElementById('explore-list').innerHTML = filtered.length ? filtered.map(postCardHtml).join('') : '<p class="muted">'+(cloudUser ? 'No matching posts.' : 'Sign in to explore live posts.')+'</p>';
    var mine = cloudUser ? posts.filter(function(p){ return p.user_id === cloudUser.uid; }) : [];
    document.getElementById('my-posts-list').innerHTML = mine.length ? mine.map(postCardHtml).join('') : '<p class="muted">'+(cloudUser ? 'You have not published any posts yet.' : 'Sign in to see your posts.')+'</p>';
  }
  document.getElementById('post-form').onsubmit = async function(e){
    e.preventDefault();
    if(!window.RAMBU_FIREBASE || !cloudUser){
      toast('Please sign in first to publish');
      openCloudAuth();
      return;
    }
    var text = document.getElementById('post-text').value.trim();
    if(!text) return;
    var btn = document.getElementById('post-submit-btn');
    btn.disabled = true;
    try {
      var fileInput = document.getElementById('post-file');
      var mediaUrl = '';
      if(fileInput && fileInput.files && fileInput.files[0]){
        toast('Uploading photo...');
        mediaUrl = await window.RAMBU_FIREBASE.uploadFile(fileInput.files[0]);
      }
      await window.RAMBU_FIREBASE.createItem({
        title: document.getElementById('post-tag').value,
        body: text,
        mediaUrl: mediaUrl
      });
      e.target.reset();
      toast('Post saved to Firestore');
      switchTab('feed');
    } catch(err){
      toast(err && err.message ? err.message : 'Failed to save post');
    } finally {
      btn.disabled = false;
    }
  };
  var activeLives = [];
  var liveListUnsub = null;
  var activeLiveRole = '';
  var activeLiveId = '';
  var activeLiveTitle = '';
  var origSwitchTab = window.switchTab;
  function setLiveStatus(text){
    var el = document.getElementById('live-player-status');
    if(el) el.textContent = text || '';
  }
  function hideUnmuteBtn(){
    var b = document.getElementById('live-unmute-btn');
    if(b) b.style.display = 'none';
  }
  function showUnmuteBtn(){
    var b = document.getElementById('live-unmute-btn');
    if(!b) return;
    b.style.display = 'inline-flex';
    b.onclick = function(){
      var v = document.getElementById('rambu-social-live-video');
      if(v){ v.muted = false; v.play().catch(function(){}); }
      b.style.display = 'none';
    };
  }
  function resetLiveRoomUi(){
    activeLiveRole = '';
    activeLiveId = '';
    activeLiveTitle = '';
    var card = document.getElementById('live-room-card');
    var hc = document.getElementById('live-host-controls');
    var vc = document.getElementById('live-viewer-controls');
    var v = document.getElementById('rambu-social-live-video');
    var mBtn = document.getElementById('live-mute-btn');
    var cBtn = document.getElementById('live-cam-btn');
    if(card) card.style.display = 'none';
    if(hc) hc.style.display = 'none';
    if(vc) vc.style.display = 'none';
    if(mBtn) mBtn.textContent = 'Mute';
    if(cBtn) cBtn.textContent = 'Camera Off';
    if(v){ v.srcObject = null; v.removeAttribute('src'); }
    hideUnmuteBtn();
    setLiveStatus('Ready');
  }
  function renderLivesList(){
    var listEl = document.getElementById('active-lives-list');
    if(!listEl) return;
    if(!cloudUser){
      listEl.innerHTML = '<p class="muted">Sign in with Google or Email to watch or start a live stream.</p>';
      return;
    }
    if(!activeLives.length){
      listEl.innerHTML = '<p class="muted">No live streams right now. Use Go Live above to start broadcasting.</p>';
      return;
    }
    listEl.innerHTML = activeLives.map(function(s){
      var title = esc(s.title || 'Live Stream');
      var host = esc(s.host_name || 'Creator');
      var cat = esc(s.category || 'General');
      var idAttr = esc(s.id || '');
      var isMine = cloudUser && s.host_uid === cloudUser.uid && activeLiveId === s.id;
      return '<div class="list-item"><div style="min-width:0;"><strong>'+title+'</strong><div class="small">'+host+' · '+cat+'</div></div>'+(isMine ? '<span class="small" style="color:#fda4af;font-weight:700;">Broadcasting</span>' : '<button type="button" class="btn btn-primary btn-sm" onclick="socialJoinLive(\\''+idAttr+'\\')">Watch</button>')+'</div>';
    }).join('');
  }
  function subscribeActiveLives(){
    if(liveListUnsub){ try{ liveListUnsub(); }catch(_){} liveListUnsub = null; }
    if(!cloudUser || !window.RAMBU_WEBRTC || typeof window.RAMBU_WEBRTC.listActiveLives !== 'function'){
      activeLives = [];
      renderLivesList();
      return;
    }
    liveListUnsub = window.RAMBU_WEBRTC.listActiveLives(function(list){
      activeLives = Array.isArray(list) ? list : [];
      renderLivesList();
    }, function(err){
      var listEl = document.getElementById('active-lives-list');
      if(listEl) listEl.innerHTML = '<p class="muted" style="color:#fda4af;">'+esc(err && err.message ? err.message : 'Could not load live streams.')+'</p>';
    });
  }
  async function cleanupActiveLive(){
    if(!window.RAMBU_WEBRTC) { resetLiveRoomUi(); return; }
    try {
      if(activeLiveRole === 'host' && typeof window.RAMBU_WEBRTC.endHostLive === 'function'){
        await window.RAMBU_WEBRTC.endHostLive();
      } else if(activeLiveRole === 'viewer' && typeof window.RAMBU_WEBRTC.leaveLive === 'function'){
        await window.RAMBU_WEBRTC.leaveLive();
      }
    } catch(_){}
    resetLiveRoomUi();
  }
  window.socialToggleMute = function(){
    if(!window.RAMBU_WEBRTC || typeof window.RAMBU_WEBRTC.toggleMute !== 'function') return;
    var muted = window.RAMBU_WEBRTC.toggleMute();
    var btn = document.getElementById('live-mute-btn');
    if(btn) btn.textContent = muted ? 'Unmute' : 'Mute';
  };
  window.socialToggleCam = function(){
    if(!window.RAMBU_WEBRTC || typeof window.RAMBU_WEBRTC.toggleCamera !== 'function') return;
    var off = window.RAMBU_WEBRTC.toggleCamera();
    var btn = document.getElementById('live-cam-btn');
    if(btn) btn.textContent = off ? 'Camera On' : 'Camera Off';
  };
  window.socialEndLive = async function(){
    await cleanupActiveLive();
    toast('Live stream ended');
  };
  window.socialLeaveLive = async function(){
    await cleanupActiveLive();
    toast('Left live room');
  };
  window.socialJoinLive = async function(liveId){
    if(!cloudUser){ toast('Sign in first to watch live'); openCloudAuth(); return; }
    if(!window.RAMBU_WEBRTC || typeof window.RAMBU_WEBRTC.joinLive !== 'function'){
      toast('Live streaming is still loading'); return;
    }
    var found = activeLives.find(function(x){ return x.id === liveId; });
    await cleanupActiveLive();
    activeLiveRole = 'viewer';
    activeLiveId = liveId;
    activeLiveTitle = (found && found.title) ? found.title : 'Live Stream';
    var card = document.getElementById('live-room-card');
    var hc = document.getElementById('live-host-controls');
    var vc = document.getElementById('live-viewer-controls');
    var v = document.getElementById('rambu-social-live-video');
    document.getElementById('live-room-title').textContent = activeLiveTitle;
    document.getElementById('live-room-meta').textContent = (found && found.host_name ? found.host_name : 'Creator') + ' · WebRTC live';
    if(card) card.style.display = 'block';
    if(hc) hc.style.display = 'none';
    if(vc) vc.style.display = 'flex';
    if(v){ v.muted = false; v.style.transform = 'none'; }
    hideUnmuteBtn();
    setLiveStatus('Connecting...');
    switchTab('live');
    try {
      await window.RAMBU_WEBRTC.joinLive({
        liveId: liveId,
        videoEl: v,
        onState: function(st){ setLiveStatus(st); },
        onAutoplayBlocked: function(){ showUnmuteBtn(); },
        onEnded: function(){
          toast('Host ended the live stream');
          resetLiveRoomUi();
        }
      });
    } catch(err){
      setLiveStatus('Error');
      toast(err && err.message ? err.message : 'Could not join live');
    }
  };
  window.socialReconnectLive = async function(){
    if(!activeLiveId || !window.RAMBU_WEBRTC) return;
    setLiveStatus('Reconnecting...');
    hideUnmuteBtn();
    var v = document.getElementById('rambu-social-live-video');
    try {
      if(typeof window.RAMBU_WEBRTC.reconnectLive === 'function'){
        await window.RAMBU_WEBRTC.reconnectLive({
          liveId: activeLiveId,
          videoEl: v,
          onState: function(st){ setLiveStatus(st); },
          onAutoplayBlocked: function(){ showUnmuteBtn(); },
          onEnded: function(){ toast('Host ended the live stream'); resetLiveRoomUi(); }
        });
      } else {
        await window.socialJoinLive(activeLiveId);
      }
    } catch(err){
      setLiveStatus('Error');
      toast(err && err.message ? err.message : 'Reconnect failed');
    }
  };
  document.getElementById('go-live-form').onsubmit = async function(e){
    e.preventDefault();
    if(!cloudUser){ toast('Sign in first to go live'); openCloudAuth(); return; }
    if(!window.RAMBU_WEBRTC || typeof window.RAMBU_WEBRTC.startHostLive !== 'function'){
      toast('Live streaming is still loading'); return;
    }
    var title = (document.getElementById('live-title').value || '').trim() || 'Live Stream';
    var category = document.getElementById('live-category').value || 'General';
    var btn = document.getElementById('go-live-btn');
    btn.disabled = true;
    try {
      await cleanupActiveLive();
      var liveId = 'live_' + cloudUser.uid.slice(0, 8) + '_' + Date.now();
      activeLiveRole = 'host';
      activeLiveId = liveId;
      activeLiveTitle = title;
      var card = document.getElementById('live-room-card');
      var hc = document.getElementById('live-host-controls');
      var vc = document.getElementById('live-viewer-controls');
      var v = document.getElementById('rambu-social-live-video');
      document.getElementById('live-room-title').textContent = title;
      document.getElementById('live-room-meta').textContent = category + ' · Broadcasting your camera';
      if(card) card.style.display = 'block';
      if(hc) hc.style.display = 'flex';
      if(vc) vc.style.display = 'none';
      if(v){ v.muted = true; v.style.transform = 'scaleX(-1)'; }
      hideUnmuteBtn();
      setLiveStatus('Starting camera...');
      await window.RAMBU_WEBRTC.startHostLive({
        liveId: liveId,
        title: title,
        category: category,
        videoEl: v,
        onState: function(st){ setLiveStatus(st); },
        onViewerCount: function(cnt){ setLiveStatus('LIVE · ' + cnt + ' watching'); }
      });
      e.target.reset();
      toast('You are live');
    } catch(err){
      resetLiveRoomUi();
      toast(err && err.message ? err.message : 'Could not start camera');
    } finally {
      btn.disabled = false;
    }
  };
  window.switchTab = function(id){
    if(id !== 'live' && activeLiveRole){
      cleanupActiveLive();
    }
    if(typeof origSwitchTab === 'function') origSwitchTab(id);
    if(id === 'live') renderLivesList();
  };
  document.getElementById('explore-search').oninput = render;
  window.addEventListener('rambu:auth', function(ev){
    var nextUser = ev.detail && ev.detail.user;
    if(!nextUser && activeLiveRole) cleanupActiveLive();
    cloudUser = nextUser;
    subscribeActiveLives();
    render();
  });
  window.addEventListener('rambu:items', function(ev){ posts = (ev.detail && ev.detail.items) || []; feedErr = ev.detail && ev.detail.error; render(); });
  function bindExisting(){
    if(window.RAMBU_FIREBASE){
      cloudUser = window.RAMBU_FIREBASE.getUser();
      posts = window.RAMBU_FIREBASE.getItems();
      subscribeActiveLives();
      render();
    }
  }
  setTimeout(bindExisting, 150);
  render();`;
  return baseDocument(title, body, script);
}

function buildShopHtml(title: string, safePrompt: string): string {
  const body = `
  <section id="view-shop" class="view active">
    <div class="seg" id="cat-filters">
      <button type="button" class="active" data-cat="All">All</button>
      <button type="button" data-cat="Carry">Carry</button>
      <button type="button" data-cat="Audio">Audio</button>
      <button type="button" data-cat="Apparel">Apparel</button>
    </div>
    <div id="product-grid" class="grid-2"></div>
  </section>
  <section id="view-cart" class="view">
    <div class="card">
      <h2 style="margin-bottom:10px;">Your Cart</h2>
      <div id="cart-items"></div>
      <div class="field" style="margin-top:12px;"><label for="promo">Promo code (try SAVE10)</label><div class="row"><input id="promo" placeholder="SAVE10" /><button type="button" class="btn" id="apply-promo">Apply</button></div></div>
      <div class="row" style="margin:12px 0;"><strong>Total</strong><strong class="price pos" id="cart-total">$0.00</strong></div>
      <button type="button" class="btn btn-primary" style="width:100%;" id="checkout-btn">Place Order</button>
    </div>
  </section>
  <section id="view-about" class="view">
    <div class="card card-accent"><h2 style="margin-bottom:8px;">${escapeHtml(title)}</h2><p class="muted">${safePrompt}</p></div>
  </section>
  <nav class="tabs-bar">
    <button class="tab-btn active" data-tab="shop" onclick="switchTab('shop')">Shop</button>
    <button class="tab-btn" data-tab="cart" onclick="switchTab('cart')" id="cart-tab-btn">Cart (0)</button>
    <button class="tab-btn" data-tab="about" onclick="switchTab('about')">About</button>
  </nav>`;
  const script = `
  var products = [
    { id: 1, name: 'Field Sling', cat: 'Carry', price: 89 },
    { id: 2, name: 'Studio Cans', cat: 'Audio', price: 179 },
    { id: 3, name: 'Heavy Hoodie', cat: 'Apparel', price: 112 },
    { id: 4, name: 'Desk Pack', cat: 'Carry', price: 135 }
  ];
  var cart = loadState('rambu_shop_cart_v1', []);
  var cat = 'All', discount = 0;
  window.addToCart = function(id){
    var p = products.find(function(x){return x.id===id;});
    var existing = cart.find(function(x){return x.id===id;});
    if(existing) existing.qty += 1; else cart.push({ id: p.id, name: p.name, price: p.price, qty: 1 });
    toast('Added ' + p.name);
    render();
  };
  window.chgQty = function(id, d){
    cart = cart.map(function(x){ if(x.id===id) x.qty += d; return x; }).filter(function(x){return x.qty>0;});
    render();
  };
  function render(){
    saveState('rambu_shop_cart_v1', cart);
    var shown = cat==='All' ? products : products.filter(function(p){return p.cat===cat;});
    document.getElementById('product-grid').innerHTML = shown.map(function(p){
      return '<div class="card"><div style="height:82px;border-radius:10px;background:linear-gradient(135deg,#221836,#181822 70%,#302813);margin-bottom:10px;"></div><h3>'+p.name+'</h3><div class="row" style="margin:6px 0 10px;"><span class="small">'+p.cat+'</span><span class="price pos">$'+p.price+'</span></div><button type="button" class="btn btn-primary btn-sm" style="width:100%;" onclick="addToCart('+p.id+')">Add to Cart</button></div>';
    }).join('');
    var count = cart.reduce(function(s,x){return s+x.qty;},0);
    document.getElementById('cart-tab-btn').textContent = 'Cart ('+count+')';
    document.getElementById('cart-items').innerHTML = cart.length ? cart.map(function(x){
      return '<div class="list-item"><div><strong>'+x.name+'</strong><div class="small">$'+x.price+' each</div></div><div class="row"><button class="btn btn-sm" type="button" onclick="chgQty('+x.id+',-1)">-</button><span class="price">'+x.qty+'</span><button class="btn btn-sm" type="button" onclick="chgQty('+x.id+',1)">+</button></div></div>';
    }).join('') : '<p class="muted">Your cart is empty.</p>';
    var sub = cart.reduce(function(s,x){return s + x.price*x.qty;},0);
    var tot = Math.max(0, sub * (1 - discount));
    document.getElementById('cart-total').textContent = '$' + tot.toFixed(2);
  }
  document.querySelectorAll('[data-cat]').forEach(function(b){ b.onclick=function(){ cat=b.dataset.cat; document.querySelectorAll('[data-cat]').forEach(function(x){x.classList.toggle('active',x===b);}); render(); }; });
  document.getElementById('apply-promo').onclick = function(){ if(document.getElementById('promo').value.trim().toUpperCase()==='SAVE10'){ discount=0.1; toast('10% discount applied'); render(); } else { toast('Use code SAVE10'); } };
  document.getElementById('checkout-btn').onclick = function(){ if(!cart.length){ toast('Add an item first'); return; } cart=[]; discount=0; toast('Order confirmed!'); render(); switchTab('shop'); };
  render();`;
  return baseDocument(title, body, script);
}

function buildChatHtml(title: string, safePrompt: string): string {
  const body = `
  <section id="view-threads" class="view active">
    <div class="card">
      <div class="row" style="margin-bottom:10px;"><h2>Messages</h2><button class="btn btn-sm btn-primary" type="button" id="new-chat-btn">New</button></div>
      <div id="thread-list"></div>
    </div>
    <div class="card"><span class="small">Built from prompt</span><p class="muted" style="margin-top:4px;">${safePrompt}</p></div>
  </section>
  <section id="view-room" class="view">
    <div class="card">
      <div class="row" style="margin-bottom:10px;"><button type="button" class="btn btn-sm" onclick="switchTab('threads')">Back</button><h3 id="room-title">Room</h3><span class="small pos">Online</span></div>
      <div id="room-msgs" style="display:flex;flex-direction:column;gap:8px;min-height:220px;margin-bottom:12px;"></div>
      <form id="msg-form" class="row"><input id="msg-input" required placeholder="Type a message..." /><button class="btn btn-primary" type="submit">Send</button></form>
    </div>
  </section>
  <nav class="tabs-bar">
    <button class="tab-btn active" data-tab="threads" onclick="switchTab('threads')">Chats</button>
    <button class="tab-btn" data-tab="room" onclick="switchTab('room')">Active Room</button>
  </nav>`;
  const script = `
  var threads = loadState('rambu_chat_v1', [
    { id: 1, name: 'Product Design', msgs: [{ from: 'them', text: 'Ready to review the mobile flow?' }] },
    { id: 2, name: 'Launch Crew', msgs: [{ from: 'them', text: 'Deployment link is live.' }] }
  ]);
  var activeId = threads[0].id;
  window.openRoom = function(id){ activeId = id; render(); switchTab('room'); };
  function render(){
    saveState('rambu_chat_v1', threads);
    document.getElementById('thread-list').innerHTML = threads.map(function(t){
      var last = t.msgs[t.msgs.length-1];
      return '<div class="list-item" style="cursor:pointer;" onclick="openRoom('+t.id+')"><div class="row"><div class="avatar">'+t.name.slice(0,2).toUpperCase()+'</div><div><strong>'+t.name+'</strong><div class="small">'+(last?last.text:'Start chatting')+'</div></div></div><button class="btn btn-sm" type="button">Open</button></div>';
    }).join('');
    var active = threads.find(function(t){return t.id===activeId;}) || threads[0];
    document.getElementById('room-title').textContent = active.name;
    document.getElementById('room-msgs').innerHTML = active.msgs.map(function(m){
      var align = m.from==='me' ? 'align-self:flex-end;background:#facc15;color:#09090d;' : 'align-self:flex-start;background:#221836;color:#f4f3f8;border:1px solid rgba(124,58,237,0.35);';
      return '<div style="max-width:80%;padding:9px 12px;border-radius:12px;font-size:13px;'+align+'">'+m.text+'</div>';
    }).join('');
  }
  document.getElementById('new-chat-btn').onclick = function(){ var id = Date.now(); threads.unshift({id:id,name:'Room #'+(threads.length+1),msgs:[{from:'them',text:'Channel created.'}]}); activeId=id; render(); switchTab('room'); };
  document.getElementById('msg-form').onsubmit = function(e){
    e.preventDefault();
    var txt = document.getElementById('msg-input').value.trim();
    if(!txt)return;
    var active = threads.find(function(t){return t.id===activeId;});
    active.msgs.push({from:'me',text:txt.replace(/</g,'&lt;')});
    e.target.reset();
    render();
    setTimeout(function(){ active.msgs.push({from:'them',text:'Got it! Saved to conversation.'}); render(); }, 600);
  };
  render();`;
  return baseDocument(title, body, script);
}

function buildPlayStoreHtml(title: string, safePrompt: string): string {
  const body = `
  <section id="view-discover" class="view active">
    <div class="card card-accent"><h2>Featured Apps</h2><p class="muted" style="margin-top:4px;">${safePrompt}</p></div>
    <div class="card" id="apps-list"></div>
  </section>
  <section id="view-library" class="view">
    <div class="card"><h2 style="margin-bottom:10px;">Installed Library</h2><div id="lib-list"></div></div>
  </section>
  <nav class="tabs-bar">
    <button class="tab-btn active" data-tab="discover" onclick="switchTab('discover')">Discover</button>
    <button class="tab-btn" data-tab="library" onclick="switchTab('library')">Library</button>
  </nav>`;
  const script = `
  var apps = loadState('rambu_play_v1', [
    { id: 1, name: 'NovaNotes', cat: 'Productivity', size: '18 MB', installed: true },
    { id: 2, name: 'BeatForge', cat: 'Music', size: '42 MB', installed: false },
    { id: 3, name: 'SprintTrack', cat: 'Fitness', size: '24 MB', installed: false }
  ]);
  window.toggleInstall = function(id){
    apps = apps.map(function(a){ if(a.id===id){ a.installed=!a.installed; toast(a.installed?a.name+' installed':a.name+' removed'); } return a; });
    render();
  };
  function render(){
    saveState('rambu_play_v1', apps);
    var row = function(a){ return '<div class="list-item"><div class="row"><div class="avatar">'+a.name.slice(0,2)+'</div><div><strong>'+a.name+'</strong><div class="small">'+a.cat+' · '+a.size+'</div></div></div><button type="button" class="btn btn-sm '+(a.installed?'':'btn-primary')+'" onclick="toggleInstall('+a.id+')">'+(a.installed?'Uninstall':'Install')+'</button></div>'; };
    document.getElementById('apps-list').innerHTML = apps.map(row).join('');
    var inst = apps.filter(function(a){return a.installed;});
    document.getElementById('lib-list').innerHTML = inst.length ? inst.map(row).join('') : '<p class="muted">No apps installed yet.</p>';
  }
  render();`;
  return baseDocument(title, body, script);
}

function buildBusinessHtml(title: string, safePrompt: string): string {
  const body = `
  <section id="view-overview" class="view active">
    <div class="card card-accent">
      <h1 style="font-size:26px;margin-bottom:8px;">${escapeHtml(title)}</h1>
      <p class="muted" style="margin-bottom:14px;">${safePrompt}</p>
      <button class="btn btn-primary" type="button" onclick="switchTab('contact')">Start a Project</button>
    </div>
    <div class="card">
      <div class="row" style="margin-bottom:10px;"><h3>Plans</h3><div class="seg"><button type="button" class="active" id="bill-m">Monthly</button><button type="button" id="bill-p">Project</button></div></div>
      <div class="grid-2">
        <div class="card" style="background:var(--bg);"><h3>Starter</h3><div class="price pos" style="font-size:22px;margin:6px 0;" id="p1">$1,200</div><p class="small">Responsive site & mobile UX.</p></div>
        <div class="card" style="background:var(--bg);"><h3>Studio</h3><div class="price pos" style="font-size:22px;margin:6px 0;" id="p2">$2,900</div><p class="small">Full product build & launch.</p></div>
      </div>
    </div>
    <div class="card">
      <h3 style="margin-bottom:8px;">FAQ</h3>
      <div class="faq-item list-item" style="display:block;cursor:pointer;" onclick="this.classList.toggle('open')"><strong>How fast do you deliver?</strong><div class="faq-body">First interactive prototype in 5 business days with weekly milestones.</div></div>
      <div class="faq-item list-item" style="display:block;cursor:pointer;" onclick="this.classList.toggle('open')"><strong>Do you support mobile first?</strong><div class="faq-body">Yes, every layout and flow is engineered for phones first and scaled up cleanly.</div></div>
    </div>
  </section>
  <section id="view-contact" class="view">
    <form id="contact-form" class="card">
      <h2 style="margin-bottom:12px;">Contact Us</h2>
      <div class="field"><label for="c-name">Name</label><input id="c-name" required placeholder="Your name" /></div>
      <div class="field"><label for="c-email">Email</label><input id="c-email" type="email" required placeholder="you@company.com" /></div>
      <div class="field"><label for="c-msg">Project Details</label><textarea id="c-msg" required placeholder="Tell us about your goals..."></textarea></div>
      <button type="submit" class="btn btn-primary" style="width:100%;">Send Inquiry</button>
      <p id="c-done" class="small pos" style="margin-top:10px;display:none;">Thanks! Inquiry received.</p>
    </form>
  </section>
  <nav class="tabs-bar">
    <button class="tab-btn active" data-tab="overview" onclick="switchTab('overview')">Overview</button>
    <button class="tab-btn" data-tab="contact" onclick="switchTab('contact')">Contact</button>
  </nav>`;
  const script = `
  document.getElementById('bill-m').onclick = function(){ this.classList.add('active'); document.getElementById('bill-p').classList.remove('active'); document.getElementById('p1').textContent='$1,200'; document.getElementById('p2').textContent='$2,900'; };
  document.getElementById('bill-p').onclick = function(){ this.classList.add('active'); document.getElementById('bill-m').classList.remove('active'); document.getElementById('p1').textContent='$4,800'; document.getElementById('p2').textContent='$11,500'; };
  document.getElementById('contact-form').onsubmit = function(e){ e.preventDefault(); document.getElementById('c-done').style.display='block'; e.target.reset(); toast('Inquiry sent'); };`;
  return baseDocument(title, body, script);
}

function buildWorkspaceHtml(title: string, safePrompt: string): string {
  const body = `
  <section id="view-board" class="view active">
    <div class="card card-accent">
      <h2 style="margin-bottom:6px;">${escapeHtml(title)}</h2>
      <p class="muted">${safePrompt}</p>
    </div>
    <form id="item-form" class="card">
      <div class="row">
        <input id="item-input" required placeholder="Add a new item or task..." />
        <button class="btn btn-primary" type="submit">Add</button>
      </div>
    </form>
    <div class="card">
      <div class="row" style="margin-bottom:10px;">
        <div class="seg" id="ws-filter">
          <button type="button" class="active" data-wf="all">All</button>
          <button type="button" data-wf="open">Open</button>
          <button type="button" data-wf="done">Done</button>
        </div>
        <span class="small" id="ws-count">0 items</span>
      </div>
      <div id="ws-list"></div>
    </div>
  </section>
  <section id="view-notes" class="view">
    <div class="card">
      <h2 style="margin-bottom:8px;">Notes</h2>
      <textarea id="ws-notes" rows="8" placeholder="Write notes here..."></textarea>
    </div>
  </section>
  <nav class="tabs-bar">
    <button class="tab-btn active" data-tab="board" onclick="switchTab('board')">Workspace</button>
    <button class="tab-btn" data-tab="notes" onclick="switchTab('notes')">Notes</button>
  </nav>`;
  const script = `
  var items = loadState('rambu_ws_items_v1', [
    { id: 1, text: 'Review mobile layout', done: true },
    { id: 2, text: 'Customize interactive controls', done: false }
  ]);
  var filter = 'all';
  var notesEl = document.getElementById('ws-notes');
  notesEl.value = loadState('rambu_ws_notes_v1', '');
  notesEl.oninput = function(){ saveState('rambu_ws_notes_v1', notesEl.value); };
  window.toggleItem = function(id){ items = items.map(function(x){ if(x.id===id) x.done=!x.done; return x; }); render(); };
  window.delItem = function(id){ items = items.filter(function(x){return x.id!==id;}); toast('Removed item'); render(); };
  function render(){
    saveState('rambu_ws_items_v1', items);
    var shown = items.filter(function(x){ return filter==='all' || (filter==='done' ? x.done : !x.done); });
    document.getElementById('ws-count').textContent = shown.length + (shown.length===1?' item':' items');
    document.getElementById('ws-list').innerHTML = shown.length ? shown.map(function(x){
      return '<div class="list-item"><button type="button" class="btn btn-sm '+(x.done?'btn-purple':'')+'" onclick="toggleItem('+x.id+')">'+(x.done?'Done':'Open')+'</button><span style="flex:1;margin:0 8px;text-decoration:'+(x.done?'line-through':'none')+';color:'+(x.done?'var(--muted)':'var(--ink)')+'">'+x.text+'</span><button type="button" class="btn btn-sm" onclick="delItem('+x.id+')">Delete</button></div>';
    }).join('') : '<p class="muted">No items in this view.</p>';
  }
  document.getElementById('item-form').onsubmit = function(e){
    e.preventDefault();
    var v = document.getElementById('item-input').value.trim();
    if(!v)return;
    items.unshift({ id: Date.now(), text: v.replace(/</g,'&lt;'), done: false });
    e.target.reset();
    toast('Item added');
    render();
  };
  document.querySelectorAll('[data-wf]').forEach(function(b){ b.onclick=function(){ filter=b.dataset.wf; document.querySelectorAll('[data-wf]').forEach(function(x){x.classList.toggle('active',x===b);}); render(); }; });
  render();`;
  return baseDocument(title, body, script);
}

/**
 * Generates a working, self-contained, interactive HTML fallback app matched to the user prompt
 * when the Gemini API call fails. All user text is HTML-escaped.
 */
export function buildFallbackAppHtml(prompt: string): string {
  const cleanPrompt = (prompt ?? '').trim() || 'Build a modern mobile-first interactive web app.';
  const kind = detectFallbackKind(cleanPrompt);
  const title = deriveAppNameFromPrompt(cleanPrompt, kind);
  const safePrompt = escapeHtml(cleanPrompt.slice(0, 280));

  switch (kind) {
    case 'football':
      return buildFootballHtml(title);
    case 'wallet':
      return buildWalletHtml(title, safePrompt);
    case 'social':
      return buildSocialHtml(title, safePrompt);
    case 'shop':
      return buildShopHtml(title, safePrompt);
    case 'playstore':
      return buildPlayStoreHtml(title, safePrompt);
    case 'chat':
      return buildChatHtml(title, safePrompt);
    case 'business':
      return buildBusinessHtml(title, safePrompt);
    default:
      return buildWorkspaceHtml(title, safePrompt);
  }
}
