// State Management
//
// Every site's feed arrives over the same socket, so the page keeps a full
// state bag per site and only the active one is rendered. Switching tabs is
// then instant and does not drop the other site's live updates.
const State = {
  site: null,
  sites: {},
  isAudioEnabled: false
};

function siteState(key) {
  if (!State.sites[key]) {
    State.sites[key] = {
      results: [],
      streaks: null,
      temperature: null,
      streakOdds: null,
      liveGame: { status: 'waiting', multiplier: 1.00, gameId: null }
    };
  }
  return State.sites[key];
}

const active = () => siteState(State.site);
const isActive = (key) => key === State.site;

// DOM Elements
const Elements = {
  status: document.getElementById('status'),
  siteTabs: document.getElementById('site-tabs'),
  roundLimit: document.getElementById('round-limit'),
  lastResult: document.getElementById('last-result'),
  tempSummary: document.getElementById('temp-summary'),
  expand: document.getElementById('expand'),
  resultsGrid: document.getElementById('results-grid'),
  statAverage: document.getElementById('stat-average'),
  statMedian: document.getElementById('stat-median'),
  statMax: document.getElementById('stat-max'),
  statSince1x: document.getElementById('stat-since1x'),
  statSince1000x: document.getElementById('stat-since1000x'),
  statSinceDouble1x: document.getElementById('stat-since-double1x'),
  liveDisplay: document.getElementById('live-display'),
  liveStatus: document.getElementById('live-status'),
  liveMultiplier: document.getElementById('live-multiplier'),
  tempStrip: document.getElementById('temp-strip'),
  tempWindow: document.getElementById('temp-window'),
  tempLabel: document.getElementById('temp-label'),
  tempMarker: document.getElementById('temp-marker'),
  tempDetail: document.getElementById('temp-detail'),
  streakStrip: document.getElementById('streak-strip'),
  streakRule: document.getElementById('streak-rule'),
  streakCurrent: document.getElementById('streak-current'),
  streakOf: document.getElementById('streak-of'),
  streakTrack: document.getElementById('streak-track'),
  streakCaption: document.getElementById('streak-caption'),
  streakOdds: document.getElementById('streak-odds'),
  streakHistory: document.getElementById('streak-history'),
  audioToggle: document.getElementById('audio-toggle')
};

// WebSocket Logic
let ws = null;
let reconnectInterval = 3000;

function connect() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${window.location.host}`);

  ws.onopen = () => {
    Elements.status.textContent = 'Connected';
    Elements.status.className = 'status connected';
  };

  ws.onclose = () => {
    Elements.status.textContent = 'Disconnected';
    Elements.status.className = 'status disconnected';
    setTimeout(connect, reconnectInterval);
  };

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    // Messages predating the multi-site protocol carried no site tag.
    const key = data.site || 'stake';
    switch (data.type) {
      case 'history': {
        const s = siteState(key);
        s.results = data.results;
        if (data.streaks) s.streaks = data.streaks;
        s.temperature = data.temperature || null;
        s.streakOdds = data.streakOdds || null;
        if (isActive(key)) renderAll();
        break;
      }
      case 'result':
        handleNewResult(key, data.result, data.temperature, data.streakOdds);
        break;
      case 'live':
        handleLive(key, data.state);
        break;
    }
  };
}

function handleNewResult(key, result, temperature, streakOdds) {
  const s = siteState(key);
  s.results.unshift(result);
  if (s.results.length > 1000) s.results.pop();
  if (temperature !== undefined) s.temperature = temperature;
  if (streakOdds !== undefined) s.streakOdds = streakOdds;

  s.streaks = {
    gamesSinceLast1x: result.gamesSinceLast1x,
    gamesSinceLast1000x: result.gamesSinceLast1000x,
    gamesSinceDouble1x: result.gamesSinceDouble1x
  };

  if (!isActive(key)) return; // background site: keep the data, skip the DOM

  addNewPill(result);
  updateStats();
  updateTemperature();
  updateStreakOdds();

  if (State.isAudioEnabled) playAlert(result.multiplier);
}

function handleLive(key, state) {
  const s = siteState(key);
  const prevStatus = s.liveGame.status; // captured before the store — the reset below needs the transition
  s.liveGame = { ...state };
  if (isActive(key) && prevStatus !== state.status) updateLiveDisplay(state, prevStatus);
}

// UI Rendering Helpers
let displayMultiplier = 1.00;
let lastFrameTime = performance.now();

function animateMultiplier() {
  const now = performance.now();
  const dt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;

  const liveGame = State.site ? active().liveGame : { status: 'waiting', multiplier: 1.00 };
  const targetMultiplier = parseFloat(liveGame.multiplier) || 1.00;
  const status = liveGame.status;

  if (status === 'in_progress') {
    // 1. Prediction: Always drift upwards at the base crash rate (~6% per second)
    // This ensures the number never stops moving even if packets are slow.
    const drift = displayMultiplier * 0.06 * dt;
    displayMultiplier += drift;

    // 2. Correction: If we are behind the server's last known value, catch up.
    // We use a relatively high catch-up factor to stay close to reality.
    if (displayMultiplier < targetMultiplier) {
      displayMultiplier += (targetMultiplier - displayMultiplier) * 0.2;
    }

    // 3. Safety: Don't let the prediction fly too far ahead of the last known server value
    // (cap at 0.1x ahead to maintain accuracy)
    if (displayMultiplier > targetMultiplier + 0.1) {
      displayMultiplier = targetMultiplier + 0.1;
    }
  } else {
    displayMultiplier = targetMultiplier;
  }

  const reading = formatMultiplier(displayMultiplier).slice(0, -1);
  if (Elements.liveMultiplier.textContent !== reading) {
    Elements.liveMultiplier.textContent = reading;
    Elements.liveMultiplier.parentElement.classList.toggle('long-reading', reading.length > 5);
  }
  if (status === 'in_progress') {
    const tier = getColorClass(displayMultiplier);
    if (Elements.liveDisplay.dataset.tier !== tier) Elements.liveDisplay.dataset.tier = tier;
  }

  requestAnimationFrame(animateMultiplier);
}

requestAnimationFrame(animateMultiplier);

function updateLiveDisplay(state, prevStatus = state.status) {
  const { status } = state;

  // Reset display when a new game starts
  if (status === 'starting' || status === 'start' || (status === 'in_progress' && prevStatus !== 'in_progress')) {
    displayMultiplier = 1.00;
  }

  const labels = {
    in_progress: 'In progress',
    starting: 'Preparing round',
    start: 'Starting round',
    crash: 'Crashed',
    waiting: SiteTabs.find(State.site).enabled === false ? 'Archive only' : 'Waiting for next round',
    pending: 'Waiting for next round'
  };

  Elements.liveStatus.textContent = labels[status] || status;
  Elements.liveDisplay.className = `live-display ${status}`;
  if (status === 'in_progress') {
    Elements.liveDisplay.dataset.tier = getColorClass(state.multiplier);
  } else {
    delete Elements.liveDisplay.dataset.tier;
  }
}

function roundElement(result) {
  const item = document.createElement('div');
  item.className = 'round';
  const pill = document.createElement('span');
  pill.className = `pill ${getColorClass(result.multiplier)}`;
  pill.textContent = formatMultiplier(result.multiplier);
  if (result.multiplier >= 10000) {
    pill.textContent = Math.floor(result.multiplier) + 'x';
    pill.classList.add('large');
  }
  const id = document.createElement('span');
  id.className = 'game-id';
  id.textContent = result.gameId;
  const time = document.createElement('time');
  time.dateTime = result.timestamp;
  const date = new Date(result.timestamp);
  time.textContent = date.toLocaleString();
  item.title = `Game: ${result.gameId}\n${time.textContent}`;
  item.append(pill, id, time);
  return item;
}

function addNewPill(result) {
  const item = roundElement(result);
  item.classList.add('new');
  const grid = Elements.resultsGrid;
  grid.prepend(item);
  if (grid.children.length > 200) grid.lastChild.remove();
}

function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    average: values.reduce((a, b) => a + b, 0) / values.length,
    median: sorted[Math.floor(values.length / 2)],
    max: sorted[sorted.length - 1]
  };
}

// From oldest to newest, summarize groups of consecutive rounds.
// A log scale keeps an occasional extreme result from flattening the whole line.
function drawTrends(values) {
  const size = Math.max(1, Math.ceil(values.length / 32));
  const groups = [];
  for (let i = 0; i < values.length; i += size) {
    groups.unshift(summarize(values.slice(i, i + size)));
  }
  for (const key of ['average', 'median', 'max']) {
    const svg = document.getElementById('stat-' + key).nextElementSibling;
    if (groups.length < 2) {
      svg.replaceChildren();
      continue;
    }
    const series = groups.map(group => Math.log(group[key]));
    const min = Math.min(...series);
    const range = Math.max(...series) - min;
    const points = series.map((value, i) => {
      const x = i * 240 / (series.length - 1);
      const y = range ? 40 - 36 * (value - min) / range : 22;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    svg.innerHTML = `
      <title>${key} by groups of up to ${size} rounds, oldest first (log scale)</title>
      <defs>
        <linearGradient id="fill-${key}" x1="0" x2="0" y1="0" y2="1">
          <stop stop-color="currentColor" stop-opacity=".34"/>
          <stop offset="1" stop-color="currentColor" stop-opacity=".02"/>
        </linearGradient>
      </defs>
      <polygon points="0,46 ${points} 240,46" fill="url(#fill-${key})"/>
      <polyline points="${points}" fill="none" stroke="currentColor" stroke-width="1.8"
        stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  }
}

function updateStats() {
  const s = active();
  const values = s.results.slice(0, Number(Elements.roundLimit.value)).map(r => r.multiplier);
  const dist = { red: 0, orange: 0, green: 0, purple: 0, turquoise: 0 };
  values.forEach(value => dist[getColorClass(value)]++);
  renderDistribution(dist);
  drawTrends(values);

  if (!values.length) {
    [Elements.statAverage, Elements.statMedian, Elements.statMax, Elements.lastResult,
     Elements.statSince1x, Elements.statSince1000x, Elements.statSinceDouble1x]
      .forEach(el => { el.textContent = '—'; });
    return;
  }

  Elements.lastResult.textContent = formatMultiplier(values[0]);
  Elements.lastResult.className = getColorClass(values[0]);
  const { average, median, max } = summarize(values);
  Elements.statAverage.textContent = average.toFixed(2) + 'x';
  Elements.statMedian.textContent = median.toFixed(2) + 'x';
  Elements.statMax.textContent = formatMultiplier(max);

  const streaks = s.streaks || s.results[0];
  Elements.statSince1x.textContent = streaks.gamesSinceLast1x?.toLocaleString() ?? '—';
  Elements.statSince1000x.textContent = streaks.gamesSinceLast1000x?.toLocaleString() ?? '—';
  Elements.statSinceDouble1x.textContent = streaks.gamesSinceDouble1x?.toLocaleString() ?? '—';
}

// Server-computed: z-score of the last N rounds' under-2x share against this
// site's own all-time share (see buildTemperature in lib/store.js). Positive z
// means more early crashes than usual. The marker spans -3..+3 sd.
function updateTemperature() {
  const t = active().temperature;
  const strip = Elements.tempStrip;

  if (!t) {
    strip.dataset.label = 'none';
    Elements.tempSummary.textContent = 'Not enough history yet';
    Elements.tempWindow.textContent = '';
    Elements.tempLabel.textContent = '—';
    Elements.tempMarker.style.left = '50%';
    Elements.tempDetail.textContent = 'Not enough history yet for a baseline.';
    return;
  }

  const z = t.z;
  const clamped = Math.max(-3, Math.min(3, z));
  strip.dataset.label = t.label;
  Elements.tempSummary.innerHTML = `<strong>${t.pctLt2.toFixed(1)}%</strong> under 2x`;
  Elements.tempWindow.textContent = `Last ${t.window} rounds`;
  Elements.tempLabel.textContent = t.label;
  Elements.tempMarker.style.left = `${((clamped + 3) / 6) * 100}%`;

  const sign = z >= 0 ? '+' : '−';
  const inst = `${t.instants} instant${t.instants === 1 ? '' : 's'} vs ${t.expectedInstants.toFixed(1)} expected`;
  Elements.tempDetail.textContent =
    `${t.pctLt2.toFixed(1)}% under 2x vs ${t.baseline.pctLt2.toFixed(1)}% all-time (z ${sign}${Math.abs(z).toFixed(2)}) · ${inst}`;
}

// Server-computed (see buildStreakOdds in lib/store.js): the run of
// consecutive under-threshold rounds the archive currently ends on, the record,
// the last run that reached minLen, and the chance of one starting in the next
// hour / day / week under independent rounds. Odds only — never a prediction.
function formatPct(v) {
  if (v == null) return '--';
  const pct = 100 * v;
  if (pct >= 10) return pct.toFixed(0) + '%';
  if (pct >= 1) return pct.toFixed(1) + '%';
  if (pct >= 0.01) return pct.toFixed(2) + '%';
  return '<0.01%';
}

function formatAgo(ms) {
  const diff = Math.max(0, Date.now() - ms);
  const m = Math.round(diff / 60000);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(diff / 3600000);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(diff / 86400000)}d ago`;
}

function updateStreakOdds() {
  const o = active().streakOdds;
  const strip = Elements.streakStrip;

  if (!o) {
    strip.dataset.state = 'none';
    Elements.streakRule.textContent = 'Not enough history yet';
    Elements.streakCurrent.textContent = '—';
    Elements.streakOf.textContent = '';
    Elements.streakTrack.replaceChildren();
    Elements.streakCaption.textContent = '';
    Elements.streakOdds.textContent = 'Not enough history yet.';
    Elements.streakHistory.textContent = '';
    return;
  }

  const mult = (x) => `${x}x`;
  strip.dataset.state = o.current >= o.minLen ? 'active' : o.current >= o.minLen / 2 ? 'building' : 'idle';
  Elements.streakRule.textContent = `Rounds under ${mult(o.threshold)}`;
  Elements.streakCurrent.textContent = o.current;
  Elements.streakOf.textContent = `/ ${o.minLen}`;
  // One segment per round. Use a continuous bar for unusually long rules.
  const segments = o.minLen > 40 ? 1 : o.minLen;
  Elements.streakTrack.replaceChildren();
  for (let i = 0; i < segments; i++) {
    const segment = document.createElement('span');
    const fill = segments === 1 ? Math.min(1, o.current / o.minLen) : Number(i < o.current);
    segment.style.setProperty('--fill', fill * 100 + '%');
    Elements.streakTrack.appendChild(segment);
  }
  Elements.streakCaption.textContent = o.current >= o.minLen
    ? `Active streak of ${o.current} rounds under ${mult(o.threshold)}.`
    : o.current > 0
      ? `${o.current} in a row under ${mult(o.threshold)}. This streak has a ${formatPct(o.reach)} chance of reaching ${o.minLen} rounds.`
      : `The last round reached at least ${mult(o.threshold)}. There is no active streak.`;

  Elements.streakOdds.textContent =
    `Chance of a new streak of ${o.minLen}+ rounds under ${mult(o.threshold)} starting in the next hour, day or week`;
  const odds = document.createElement('div');
  odds.className = 'odds';
  for (const [label, chance] of [['1 hour', o.odds.hour], ['24 hours', o.odds.day], ['7 days', o.odds.week]]) {
    const item = document.createElement('span');
    item.innerHTML = `${label}<strong>${formatPct(chance)}</strong>`;
    odds.appendChild(item);
  }
  Elements.streakOdds.appendChild(odds);

  const every = o.observedPerDay ? ` (about one every ${(1 / o.observedPerDay).toFixed(1)} days)` : '';
  const last = o.last && o.current < o.minLen
    ? ` The latest lasted ${o.last.len} rounds and ended ${formatAgo(o.last.endMs)}.`
    : '';
  Elements.streakHistory.textContent =
    `The longest streak was ${o.longest} rounds. ${o.count} streak${o.count === 1 ? '' : 's'} reached ${o.minLen} rounds in ${o.coveredDays.toFixed(0)} days${every}.${last}`;
}

function renderAll() {
  Elements.resultsGrid.replaceChildren(...active().results.slice(0, 200).map(roundElement));
  Elements.resultsGrid.scrollTop = 0;
  updateStats();
  updateTemperature();
  updateStreakOdds();
}

// Repaints everything from the state already held for that site.
function switchSite(key) {
  State.site = key;
  // Snap to this site's current round instead of drifting up from the other one.
  displayMultiplier = parseFloat(active().liveGame.multiplier) || 1.00;
  renderAll();
  updateLiveDisplay(active().liveGame);
}

// Audio Alerts
function playAlert(multiplier) {
  if (multiplier >= 1.01 && multiplier < 100) return;
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.connect(gain);
  gain.connect(ctx.destination);

  if (multiplier < 1.01) {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.5);
  } else if (multiplier >= 1000) {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 1);
  } else {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(440, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.3);
  }

  gain.gain.setValueAtTime(0.1, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);

  osc.start();
  osc.stop(ctx.currentTime + 1);
  osc.onended = () => ctx.close();
}

// Event Listeners
Elements.audioToggle.onclick = () => {
  State.isAudioEnabled = !State.isAudioEnabled;
  Elements.audioToggle.setAttribute('aria-pressed', State.isAudioEnabled);
  Elements.audioToggle.title = State.isAudioEnabled ? 'Mute sound alerts' : 'Enable sound alerts';
  Elements.audioToggle.querySelector('use').setAttribute('href',
    State.isAudioEnabled ? 'assets/icons.svg#sound' : 'assets/icons.svg#muted');
};

Elements.roundLimit.onchange = updateStats;
const views = document.querySelectorAll('button[data-view]');
views.forEach(button => {
  button.onclick = () => {
    views.forEach(view => view.setAttribute('aria-pressed', view === button));
    Elements.resultsGrid.dataset.view = button.dataset.view;
    Elements.resultsGrid.scrollTop = 0;
  };
});

document.querySelectorAll('[data-dialog]').forEach(button => {
  button.onclick = () => document.getElementById(button.dataset.dialog).showModal();
});
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const { top, bottom, left, right } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
      dialog.close();
    }
  };
});

if (document.fullscreenEnabled) {
  Elements.expand.hidden = false;
  Elements.expand.onclick = () => document.fullscreenElement
    ? document.exitFullscreen() : Elements.liveDisplay.requestFullscreen();
  document.addEventListener('fullscreenchange', () => {
    const full = !!document.fullscreenElement;
    Elements.expand.title = full ? 'Exit fullscreen' : 'Enter fullscreen';
    Elements.expand.setAttribute('aria-label', Elements.expand.title);
    Elements.expand.querySelector('use').setAttribute('href',
      full ? 'assets/icons.svg#collapse' : 'assets/icons.svg#expand');
  });
}

// Init — tabs first so the socket's very first messages land in a known site.
(async function init() {
  await SiteTabs.load();
  const start = SiteTabs.initial();
  SiteTabs.render(Elements.siteTabs, start, switchSite);
  switchSite(start);
  connect();
})();
