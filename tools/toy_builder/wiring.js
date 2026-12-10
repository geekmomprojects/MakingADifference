// The wiring window of the Toy Code Builder: a diagram of the Pico's pins
// and a wiring list for the toy. The builder (app.js) opens this window and
// sends it the toy's wiring each time the blocks change; clicking a part here
// selects its block in the builder.

(function () {
  const $ = (id) => document.getElementById(id);
  const SVG = "http://www.w3.org/2000/svg";
  let data = null;

  const escapeHtml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const gpNumber = (pin) => (/^GP\d+$/.test(pin) ? Number(pin.slice(2)) : 1000);

  // ---- Talking to the builder ----
  const builder = window.opener;
  function send(message) { if (builder && !builder.closed) builder.postMessage(message, "*"); }
  window.addEventListener("message", (e) => {
    if (e.source !== builder || !e.data || e.data.type !== "toy-wiring") return;
    data = e.data;
    render();
  });
  if (builder) send({ type: "wiring-ready" });
  else $("waiting").textContent = "Open this window with the Wiring… button in the Toy Code Builder.";
  $("print").addEventListener("click", () => window.print());

  // Clicking a part selects its block in the builder
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-block]");
    if (el) send({ type: "select-block", id: el.dataset.block });
  });

  // The pins each block uses, by pin: { pin: [rows] }
  function rowsByPin() {
    const byPin = new Map();
    for (const row of data.wiring.pins) {
      if (!byPin.has(row.pin)) byPin.set(row.pin, []);
      byPin.get(row.pin).push(row);
    }
    return byPin;
  }

  function render() {
    $("waiting").hidden = true;
    document.title = `Wiring for ${data.title} - Toy Code Builder`;
    $("title").textContent = `Wiring for ${data.title}`;
    $("problems").hidden = !data.hasErrors;
    $("board-label").textContent = `${data.board.label} pins`;
    const byPin = rowsByPin();
    const empty = data.wiring.pins.length === 0;
    for (const id of ["diagram-section", "pins-section", "parts-section"]) $(id).hidden = false;
    renderDiagram(byPin);
    renderList(byPin, empty);
    renderParts();
    showSelected();
  }

  // ---- The diagram: the board from above, pins 1-20 down the left side and
  // 21-40 up the right side, with what each used pin connects to ----
  function renderDiagram(byPin) {
    const header = data.board.header;
    const rows = header.length / 2;
    const pitch = 26, top = 78;
    const boardX = 300, boardW = 220, width = 820;
    const height = top + (rows - 1) * pitch + 50;
    const power = (kind) => data.wiring.parts.filter((p) => p.power === kind).map((p) => p.name);
    const powerLabels = { "3V3": power("3V3"), VBUS: power("5V") };
    const svg = [];
    svg.push(`<svg xmlns="${SVG}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(data.board.label)} pins and what they connect to">`);
    // The board and its USB socket
    svg.push(`<rect x="${boardX}" y="30" width="${boardW}" height="${height - 50}" rx="10" fill="#1f6f5c"/>`);
    svg.push(`<rect x="${boardX + boardW / 2 - 28}" y="16" width="56" height="26" rx="4" fill="#b8c2bd" stroke="#7d8a84"/>`);
    svg.push(`<text x="${boardX + boardW / 2}" y="60" text-anchor="middle" class="pinname" style="fill:#cfe0d8">USB</text>`);
    header.forEach((name, i) => {
      const left = i < rows;
      const row = left ? i : header.length - 1 - i;
      const y = top + row * pitch;
      const cx = left ? boardX + 16 : boardX + boardW - 16;
      const users = byPin.get(name) || [];
      const clash = users.some((u) => u.clash);
      let fill = "#8d9893", label = "", colour = "#1d2421", block = "", blocks = [];
      if (users.length) {
        fill = users[0].colour;
        colour = fill;
        // A clash lists just the parts' names, to keep the label short (the list has the details)
        label = clash ? `⚠ Used more than once: ${[...new Set(users.map((u) => u.name))].join(", ")}`
          : [...new Set(users.map((u) => u.text))].join(" + ");
        block = users[0].block;
        blocks = [...new Set([].concat(...users.map((u) => u.blocks)))];
      } else if (name === "GND") {
        fill = "#111";
      } else if (powerLabels[name] && powerLabels[name].length) {
        fill = "#c0392b"; colour = "#c0392b";
        label = `${name === "VBUS" ? "5V (USB)" : "3.3V"} for ${powerLabels[name].join(", ")}`;
      } else if (name === "3V3" || name === "VBUS" || name === "VSYS") {
        fill = "#c76a5f";
      }
      const pinText = left ? `<text x="${cx + 16}" y="${y + 4}" class="pinname">${escapeHtml(name)}</text>`
        : `<text x="${cx - 16}" y="${y + 4}" text-anchor="end" class="pinname">${escapeHtml(name)}</text>`;
      let outside = "";
      if (label) {
        const edge = left ? boardX : boardX + boardW;
        const end = left ? edge - 22 : edge + 22;
        outside = `<line x1="${edge}" y1="${y}" x2="${end}" y2="${y}" stroke="${colour}" stroke-width="2"/>` +
          `<text x="${left ? end - 4 : end + 4}" y="${y + 4}" ${left ? 'text-anchor="end"' : ""} class="label" fill="${colour}">${escapeHtml(label)}</text>`;
      }
      const attrs = block ? ` class="used${clash ? " clash" : ""}" data-block="${escapeHtml(block)}" data-blocks="${escapeHtml(blocks.join(" "))}" data-pin="${escapeHtml(name)}"` : "";
      svg.push(`<g${attrs}><circle class="halo" cx="${cx}" cy="${y}" r="12" fill="none"/>` +
        `<circle cx="${cx}" cy="${y}" r="8.5" fill="${fill}" stroke="#ffffff" stroke-width="1.5"/>` +
        `<text x="${cx}" y="${y + 3}" text-anchor="middle" class="num">${i + 1}</text>${pinText}${outside}</g>`);
    });
    svg.push("</svg>");
    $("diagram").innerHTML = svg.join("");
    // A pin used more than once: its label is highlighted (red text is for power pins)
    for (const text of document.querySelectorAll("#diagram g.clash text.label")) {
      try {
        const box = text.getBBox();
        const rect = document.createElementNS(SVG, "rect");
        for (const [k, v] of Object.entries({ x: box.x - 4, y: box.y - 2, width: box.width + 8, height: box.height + 4, rx: 3, class: "clash-mark" })) rect.setAttribute(k, v);
        text.parentNode.insertBefore(rect, text);
      } catch (e) { /* not drawn yet */ }
    }
    // Widen the drawing if a long label runs past its edge
    try {
      const svgEl = document.querySelector("#diagram svg");
      const box = svgEl.getBBox();
      const x0 = Math.min(0, Math.floor(box.x - 8)), x1 = Math.max(width, Math.ceil(box.x + box.width + 8));
      if (x0 < 0 || x1 > width) svgEl.setAttribute("viewBox", `${x0} 0 ${x1 - x0} ${height}`);
    } catch (e) { /* not drawn yet */ }
  }

  // ---- The list, in pin order ----
  function renderList(byPin, empty) {
    const header = data.board.header;
    const pins = [...byPin.keys()].sort((a, b) => gpNumber(a) - gpNumber(b) || a.localeCompare(b));
    const html = [];
    for (const pin of pins) {
      for (const row of byPin.get(pin)) {
        const number = header.indexOf(pin) + 1;
        const where = pin === "LED" ? "built-in LED" : pin;
        html.push(`<tr data-block="${escapeHtml(row.block)}" data-blocks="${escapeHtml(row.blocks.join(" "))}" class="${row.clash ? "clash" : ""}">` +
          `<td class="pin">${escapeHtml(where)}</td><td>${number ? number : "(on the board)"}</td>` +
          `<td><span class="swatch" style="background:${row.colour}"></span>${row.clash ? "⚠ Used more than once: " : ""}${escapeHtml(row.text)}</td></tr>`);
      }
    }
    if (empty) html.push('<tr><td colspan="3" class="note">No pins used yet. Add triggers and devices to the toy.</td></tr>');
    $("pins").innerHTML = html.join("");
  }

  // ---- Each part's power and notes ----
  function renderParts() {
    const names = { "3V3": "3.3V", "5V": "5V" };
    const html = data.wiring.parts.map((p) =>
      `<tr data-block="${escapeHtml(p.block)}"><td><span class="swatch" style="background:${p.colour}"></span>${escapeHtml(p.name)} <span class="note">(${escapeHtml(p.cls)})</span></td>` +
      `<td>${p.power ? `${names[p.power]} and GND` : ""}</td><td>${escapeHtml(p.note)}</td></tr>`);
    if (!html.length) html.push('<tr><td colspan="3" class="note">No parts yet.</td></tr>');
    $("parts").innerHTML = html.join("");
    const used = new Set(data.wiring.parts.map((p) => p.power).filter(Boolean));
    $("power-notes").innerHTML = ["3V3", "5V", "GND"].filter((k) => k === "GND" || used.has(k))
      .map((k) => `<strong>${k === "3V3" ? "3.3V" : k}:</strong> ${escapeHtml(data.board.power[k])}`).join("<br>");
  }

  // ---- The block selected in the builder ----
  function showSelected() {
    for (const el of document.querySelectorAll("[data-block]")) {
      const ids = (el.dataset.blocks || el.dataset.block).split(" ");
      el.classList.toggle("sel", !!data.selected && ids.includes(data.selected));
    }
  }
})();
