// Win-chance graph along the current line of play: one line (the chance of
// `side`, upwards), a filled dot on every decision the coach flagged (mark),
// and a hollow diamond on every roll that was a big stroke of luck either way.

const W = 600, H = 150, PAD = 6;
const BIG_LUCK = 0.35;       // coach.js luckLabel: "very lucky" and "very unlucky"

// mark(node): { color, small } for a dot, or null. luck(node): the roll's luck
// (null or 0 for none). side: whose win chance goes up (1 or 2).
export function renderGraph(el, line, current, onPick, mark = () => null, { luck = n => n.luck, side = 1 } = {}) {
  const n = Math.max(line.length - 1, 20);
  const x = i => PAD + (i / n) * (W - 2 * PAD);
  const y = v => PAD + (1 - v) * (H - 2 * PAD);
  const pts = [];
  let dots = '', lucky = '';
  line.forEach((node, i) => {
    const an = node.analysis;
    if (!an || an.side1Win == null) return; // not read yet: draw straight through, it fills in later
    const cx = x(i), cy = y(side === 2 ? 1 - an.side1Win : an.side1Win);
    pts.push(`${cx.toFixed(1)},${cy.toFixed(1)}`);
    const m = mark(node);
    if (m) dots += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${m.small ? 3.5 : 5.5}" fill="${m.color}" stroke="#fff" stroke-width="1.5"/>`;
    if (Math.abs(luck(node) || 0) >= BIG_LUCK) {
      const d = 6;
      lucky += `<polygon class="g-luck" points="${cx.toFixed(1)},${(cy - d).toFixed(1)} ${(cx + d).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + d).toFixed(1)} ${(cx - d).toFixed(1)},${cy.toFixed(1)}" fill="none" vector-effect="non-scaling-stroke"/>`;
    }
  });
  const ci = line.indexOf(current);
  el.innerHTML = `
<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="graph-svg">
  <rect x="0" y="0" width="${W}" height="${H / 2}" class="g-top"/>
  <rect x="0" y="${H / 2}" width="${W}" height="${H / 2}" class="g-bottom"/>
  <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="g-mid"/>
  ${ci >= 0 ? `<line x1="${x(ci)}" x2="${x(ci)}" y1="0" y2="${H}" class="g-cur"/>` : ''}
  <polyline points="${pts.join(' ')}" class="g-wr" vector-effect="non-scaling-stroke"/>
  ${lucky}
  ${dots}
</svg>`;
  el.onclick = e => {
    const r = el.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width * W - PAD) / (W - 2 * PAD) * n);
    const node = line[Math.max(0, Math.min(line.length - 1, i))];
    if (node) onPick(node);
  };
}
