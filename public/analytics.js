Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
Chart.defaults.font.size = 11;
Chart.defaults.color = '#a0a2b7';
Chart.defaults.borderColor = '#292a36';
Chart.defaults.animation = false;

const Elements = {
  siteTabs: document.getElementById('site-tabs'),
  status: document.getElementById('analytics-status'),
  analytics: document.getElementById('analytics'),
  overview: document.getElementById('overview-cards'),
  rare: document.getElementById('rare-cards'),
  topTbody: document.querySelector('#top-table tbody'),
  footnote: document.getElementById('footnote'),
  selector: document.getElementById('period-selector')
};

const State = {
  site: null,
  period: 'all',
  charts: [],
  reqId: 0   // guards against a slow response for a tab you already left
};

function fmtInt(n) {
  return Math.round(n).toLocaleString();
}

function card(label, value) {
  const div = document.createElement('div');
  div.className = 'stat-card';
  const name = document.createElement('div');
  name.className = 'stat-label';
  name.textContent = label;
  const number = document.createElement('div');
  number.className = 'stat-value';
  number.textContent = value;
  div.append(name, number);
  return div;
}

function showMessage(message) {
  Elements.analytics.hidden = true;
  Elements.status.hidden = false;
  Elements.status.textContent = message;
}

async function refresh() {
  const reqId = ++State.reqId;
  State.charts.forEach(chart => chart.destroy());
  State.charts = [];
  showMessage('Loading analytics…');

  let data;
  try {
    const params = new URLSearchParams({ site: State.site, period: State.period });
    const res = await fetch('/api/analytics?' + params);
    if (!res.ok) throw new Error('Analytics request failed with status ' + res.status);
    data = await res.json();
  } catch (e) {
    if (reqId !== State.reqId) return;
    showMessage('Failed to load analytics. Select a period to try again.');
    console.error(e);
    return;
  }
  if (reqId !== State.reqId) return;
  if (!data.total) {
    showMessage(data.error || `No ${SiteTabs.find(State.site).tab} data in this period.`);
    return;
  }

  Elements.analytics.hidden = false;
  Elements.status.hidden = true;
  renderOverview(data);
  renderRare(data);
  renderDistribution(data.distribution);
  renderBuckets(data);
  renderTop(data);
  const first = data.firstMs ? new Date(data.firstMs).toLocaleString() : '—';
  const last = data.lastMs ? new Date(data.lastMs).toLocaleString() : '—';
  Elements.footnote.textContent = `${SiteTabs.find(State.site).tab} · ${first} – ${last}`;
}

function renderOverview(d) {
  const hourly = d.bucketUnit === 'hour';
  const highest = card('Highest multiplier', formatMultiplier(d.max));
  highest.classList.add(getColorClass(d.max));
  Elements.overview.replaceChildren(
    card('Total rounds', fmtInt(d.total)),
    card(hourly ? 'Hours covered' : 'Days covered', (hourly ? d.spanHours : d.spanDays).toFixed(1)),
    card(hourly ? 'Rounds per hour' : 'Rounds per day', fmtInt(hourly ? d.gamesPerHour : d.gamesPerDay)),
    highest,
    card('Average', formatMultiplier(d.mean)),
    card('Median', formatMultiplier(d.median)),
    card('90th percentile', formatMultiplier(d.p90)),
    card('99th percentile', formatMultiplier(d.p99))
  );
}

function renderRare(d) {
  Elements.rare.replaceChildren(
    card('1,000x+ rounds', fmtInt(d.count1000x)),
    card('Average gap', d.avgGap1000x.toFixed(1)),
    card('Longest gap', fmtInt(d.maxGap1000x)),
    card('Current gap', fmtInt(d.currentGap1000x)),
    card('<1.01x rounds', fmtInt(d.countLt1_01)),
    card('Average gap', d.avgGapLt1_01.toFixed(1)),
    card('Longest gap', fmtInt(d.maxGapLt1_01)),
    card('Back-to-back', fmtInt(d.countDouble1x))
  );
}

function renderBuckets(d) {
  const hourly = d.bucketUnit === 'hour';
  const labels = d.buckets.map(b => b.key.replace('T', ' '));
  const charts = [
    ['volume', 'Rounds', 'total', '#47d8ab'],
    ['mean', 'Average multiplier', 'meanMultiplier', '#ae8bff'],
    ['1000x', '1,000x+ rounds', 'count1000x', '#42c9e6'],
    ['instant', 'Instant crashes', 'countLt', '#ff6c82']
  ];

  for (const [id, title, field, color] of charts) {
    document.getElementById('title-' + id).textContent = title + (hourly ? ' per hour' : ' per day');
    const canvas = document.getElementById('chart-' + id);
    const isLine = id === 'mean';
    const data = d.buckets.map(b => b[field]);
    const style = isLine ? {
      borderColor: color,
      backgroundColor: color + '23',
      borderWidth: 2,
      pointRadius: data.length < 20 ? 3 : 0,
      tension: .2,
      fill: true
    } : {
      backgroundColor: color + 'cf',
      borderRadius: 4,
      maxBarThickness: 45
    };
    State.charts.push(new Chart(canvas, {
      type: isLine ? 'line' : 'bar',
      data: { labels, datasets: [{ data, ...style }] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            intersect: false, mode: 'index', padding: 10,
            callbacks: {
              label: ctx => isLine ? formatMultiplier(ctx.parsed.y) : fmtInt(ctx.parsed.y)
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            border: { display: false },
            ticks: { maxTicksLimit: 6, precision: isLine ? 2 : 0 }
          },
          x: {
            grid: { display: false },
            ticks: {
              maxRotation: 0,
              autoSkipPadding: 20,
              callback: i => hourly ? labels[i].slice(11) : labels[i].slice(5)
            }
          }
        }
      }
    }));
  }
}

function renderTop(d) {
  Elements.topTbody.replaceChildren();
  d.topMultipliers.forEach((row, i) => {
    const tr = Elements.topTbody.insertRow();
    tr.insertCell().textContent = i + 1;
    const value = tr.insertCell();
    value.className = 'mult-cell ' + getColorClass(row.multiplier);
    value.textContent = formatMultiplier(row.multiplier);
    tr.insertCell().textContent = row.timestamp ? new Date(row.timestamp).toLocaleString() : '—';
    const id = tr.insertCell();
    id.className = 'game-id';
    id.textContent = row.gameId;
  });
}

function switchSite(key) {
  State.site = key;
  refresh();
}

Elements.selector.addEventListener('click', event => {
  const btn = event.target.closest('button[data-period]');
  if (!btn) return;
  State.period = btn.dataset.period;
  Elements.selector.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === btn));
  refresh();
});

(async function init() {
  await SiteTabs.load();
  const start = SiteTabs.initial();
  SiteTabs.render(Elements.siteTabs, start, switchSite);
  switchSite(start);
})();
