// Display tiers correspond to the distribution keys from the analytics API.
const tiers = [
  { key: 'red',       below: 1.01,     label: '<1.01x' },
  { key: 'orange',    below: 2,        label: '1.01–1.99x' },
  { key: 'green',     below: 100,      label: '2–99.99x' },
  { key: 'purple',    below: 1000,     label: '100–999.99x' },
  { key: 'turquoise', below: Infinity, label: '1,000x+' }
];

function getColorClass(multiplier) {
  return tiers.find(tier => multiplier < tier.below).key;
}

// Keep the monitor's truncation convention, including for whole 1,000x+ values.
function formatMultiplier(m) {
  if (m >= 1000) return Math.floor(m).toLocaleString() + 'x';
  return (Math.floor(m * 100) / 100).toFixed(2) + 'x';
}

function renderDistribution(distribution) {
  const total = tiers.reduce((sum, { key }) => sum + distribution[key], 0);
  const container = document.getElementById('distribution');
  container.replaceChildren();
  for (const { key, label } of tiers) {
    const count = distribution[key];
    const share = total ? count * 100 / total : 0;
    const percent = share > 0 && share < 0.1 ? '&lt;0.1%' : share.toFixed(1) + '%';
    const row = document.createElement('div');
    row.className = 'distribution-row ' + key;
    row.innerHTML = `
      <span class="tier-label"><i class="dot"></i></span>
      <span class="bar"><span style="width:${share}%"></span></span>
      <strong>${total ? count.toLocaleString() : '—'}</strong>
      <span>${total ? percent : '—'}</span>`;
    row.querySelector('.tier-label').append(label);
    row.title = total ? `${count.toLocaleString()} of ${total.toLocaleString()} rounds (${share.toFixed(3)}%)` : '';
    container.appendChild(row);
  }
}

function updateClock() {
  document.getElementById('clock').textContent = new Date().toISOString().slice(11, 19);
}
updateClock();
setInterval(updateClock, 1000);
