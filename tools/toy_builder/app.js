// Runs the Toy Code Builder page: sets up the block workspace, updates the
// generated code and the problem list as blocks change, and handles the
// buttons (new, open, examples, copy, download).

(function () {
  const $ = (id) => document.getElementById(id);
  const AUTOSAVE_KEY = "toyBuilder.project";

  function showMessage(text, kind) {
    const el = $("message");
    el.textContent = text;
    el.className = "message" + (kind ? " " + kind : "");
    el.hidden = false;
    clearTimeout(showMessage.timer);
    if (kind === "ok") showMessage.timer = setTimeout(() => { el.hidden = true; }, 4000);
  }

  if (!window.Blockly || !window.ToyBuilder || !window.ToyBuilder.generate) {
    showMessage("The builder couldn't start because Blockly didn't load. It needs an internet connection to download Blockly. Check the connection, then reload the page.", "error");
    return;
  }
  const ToyBuilder = window.ToyBuilder;

  // ---------- Workspace ----------
  const ws = Blockly.inject($("blockly"), {
    toolbox: ToyBuilder.toolbox,
    renderer: "zelos",
    trashcan: true,
    sounds: false,
    grid: { spacing: 24, length: 2, colour: "#d9e0dc", snap: true },
    zoom: { controls: true, wheel: true, startScale: 0.75, maxScale: 2, minScale: 0.3 },
    move: { scrollbars: true, drag: true, wheel: false },
    // Images for the zoom buttons and trash can (Blockly's default location no longer works)
    media: "https://cdn.jsdelivr.net/npm/blockly@11.1.1/media/",
  });
  ToyBuilder.setMainWorkspace(ws);
  ToyBuilder.attachWorkspaceBehaviour(ws);
  new ResizeObserver(() => Blockly.svgResize(ws)).observe($("blockly"));

  // Hover labels for the buttons in the corner of the workspace
  const cornerLabels = {
    blocklyZoomIn: "Zoom in",
    blocklyZoomOut: "Zoom out",
    blocklyZoomReset: "Re-centre the blocks",
    blocklyTrash: "Trash: drag blocks here to delete them",
  };
  for (const [cls, label] of Object.entries(cornerLabels)) {
    const el = ws.getParentSvg().querySelector("." + cls);
    if (!el) continue;
    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = label;
    el.appendChild(title);
  }

  // ---------- "More info" window (right-click a block) ----------
  const infoDialog = $("info-dialog");
  ToyBuilder.showInfo = function (title, text) {
    $("info-title").textContent = title;
    const body = $("info-text");
    body.innerHTML = "";
    for (const para of text.split("\n\n")) {
      const p = document.createElement("p");
      para.split("\n").forEach((lineText, i) => {
        if (i > 0) p.appendChild(document.createElement("br"));
        p.appendChild(document.createTextNode(lineText));
      });
      body.appendChild(p);
    }
    if (infoDialog.showModal) infoDialog.showModal(); else infoDialog.setAttribute("open", "");
  };
  infoDialog.addEventListener("click", (e) => { if (e.target === infoDialog) infoDialog.close(); });   // click outside to close

  // ---------- Resizing the side panel by dragging the bar ----------
  const layout = document.querySelector(".layout");
  const splitter = $("splitter");
  const SIDE_WIDTH_KEY = "toyBuilder.sideWidth";
  const DEFAULT_SIDE_WIDTH = 440;

  function setSideWidth(px, remember) {
    const max = Math.max(280, layout.clientWidth - 320);     // always leave room for the blocks
    const width = Math.round(Math.max(280, Math.min(px, max)));
    layout.style.setProperty("--side-width", width + "px");
    if (remember) { try { localStorage.setItem(SIDE_WIDTH_KEY, String(width)); } catch (e) { /* storage not available */ } }
    return width;
  }
  const currentSideWidth = () => $("side").getBoundingClientRect().width;

  splitter.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    splitter.setPointerCapture(e.pointerId);
    splitter.classList.add("dragging");
    document.body.classList.add("resizing");
    const move = (ev) => setSideWidth(layout.getBoundingClientRect().right - ev.clientX - splitter.offsetWidth / 2, false);
    const up = () => {
      splitter.removeEventListener("pointermove", move);
      splitter.removeEventListener("pointerup", up);
      splitter.removeEventListener("pointercancel", up);
      splitter.classList.remove("dragging");
      document.body.classList.remove("resizing");
      setSideWidth(currentSideWidth(), true);
    };
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener("pointerup", up);
    splitter.addEventListener("pointercancel", up);
  });
  splitter.addEventListener("dblclick", () => setSideWidth(DEFAULT_SIDE_WIDTH, true));
  splitter.addEventListener("keydown", (e) => {
    // Left arrow widens the side panel, right arrow narrows it
    if (e.key === "ArrowLeft") { setSideWidth(currentSideWidth() + 40, true); e.preventDefault(); }
    if (e.key === "ArrowRight") { setSideWidth(currentSideWidth() - 40, true); e.preventDefault(); }
  });
  window.addEventListener("resize", () => setSideWidth(currentSideWidth(), false));
  try {
    const saved = parseInt(localStorage.getItem(SIDE_WIDTH_KEY), 10);
    if (saved) setSideWidth(saved, false);
  } catch (e) { /* storage not available */ }

  // ---------- Showing the code, problems and files ----------
  let latest = null;

  function escapeHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function highlight(line) {
    // Grey out comments and colour strings. (Names can't contain "#" or quotes.)
    const hash = line.indexOf("#");
    const code = hash >= 0 ? line.slice(0, hash) : line;
    const comment = hash >= 0 ? line.slice(hash) : "";
    const codeHtml = escapeHtml(code).replace(/("[^"]*")/g, '<span class="s">$1</span>');
    return codeHtml + (comment ? `<span class="c">${escapeHtml(comment)}</span>` : "");
  }

  function update() {
    latest = ToyBuilder.generate(ws);

    // The project line at the end is for the builder, not for reading
    const lines = latest.code.split("\n");
    const cut = lines.findIndex((l) => l.startsWith("# ------------"));
    const shown = (cut >= 0 ? lines.slice(0, cut) : lines);
    shown.push("# (plus one line the builder uses to reopen this toy)");
    $("code").innerHTML = shown.map(highlight).join("\n");

    const list = $("problems");
    list.innerHTML = "";
    if (latest.problems.length === 0) {
      const li = document.createElement("li");
      li.className = "none";
      li.textContent = "No problems found. The toy is ready to download.";
      list.appendChild(li);
    }
    const sorted = latest.problems.slice().sort((a, b) => (a.level === b.level ? 0 : a.level === "error" ? -1 : 1));
    for (const p of sorted) {
      const li = document.createElement("li");
      li.className = p.level;
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = p.level === "error" ? "Fix" : "Check";
      const text = document.createElement("span");
      text.textContent = p.text;
      li.append(tag, text);
      list.appendChild(li);
    }

    const hasErrors = latest.problems.some((p) => p.level === "error");
    $("download-code").disabled = hasErrors;
    $("copy-code").disabled = hasErrors;
    $("download-note").hidden = !hasErrors;

    $("files").innerHTML = latest.files.map((f) => `<li>${escapeHtml(f)}</li>`).join("");

    try { localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(ToyBuilder.saveProject(ws))); } catch (e) { /* storage not available */ }
  }

  let pending = null;
  ws.addChangeListener((e) => {
    if (e.isUiEvent) return;
    clearTimeout(pending);
    pending = setTimeout(update, 150);
  });

  // Put the blocks in columns, one for each step of building a toy:
  //   1. hardware   2. actions   3. action groups and triggers   4. how it runs
  // Within a column, blocks keep their order: the order an example lists
  // them in, or (for "Tidy up") top to bottom as they are now. In column 3,
  // groups on their own come first, then triggers, then any loose blocks.
  function columnOf(b) {
    if (ToyBuilder.DEVICE_TYPES.includes(b.type)) return 0;
    if (ToyBuilder.ACTION_TYPES.includes(b.type)) return 1;
    if (b.type === "toy_run" || b.type === "game_run") return 3;
    return 2;
  }
  function rankInColumn(b) {
    if (b.type === "group") return 0;
    if (ToyBuilder.TRIGGER_TYPES.includes(b.type)) return 1;
    return 2;
  }
  function arrange(byPosition) {
    // Blocks that changed shape recently are redrawn later; draw them now,
    // so their sizes are right.
    if (Blockly.renderManagement && Blockly.renderManagement.triggerQueuedRenders) Blockly.renderManagement.triggerQueuedRenders(ws);
    const tops = ws.getTopBlocks(!!byPosition);
    const columns = [[], [], [], []];
    for (const b of tops) columns[columnOf(b)].push(b);
    columns[2] = columns[2].map((b, i) => [b, i]).sort((p, q) => rankInColumn(p[0]) - rankInColumn(q[0]) || p[1] - q[1]).map((p) => p[0]);
    Blockly.Events.setGroup(true);        // one step to undo
    try {
      let x = 20;
      for (const column of columns) {
        if (column.length === 0) continue;
        let y = 20, widest = 0;
        for (const b of column) {
          const now = b.getRelativeToSurfaceXY();
          b.moveBy(x - now.x, y - now.y);
          const size = b.getHeightWidth();
          y += size.height + 28;
          widest = Math.max(widest, size.width);
        }
        x += widest + 60;
      }
    } finally {
      Blockly.Events.setGroup(false);
    }
    showTopLeft();
  }

  // Scroll so the top left of the blocks is in view
  function showTopLeft() {
    const box = ws.getBlocksBoundingBox();
    const scale = ws.scale;
    ws.scroll(-(box.left - 20) * scale, -(box.top - 20) * scale);
  }

  function load(project, isExample) {
    ToyBuilder.loadProject(ws, project);
    $("board-select").value = ToyBuilder.board;
    if (isExample) arrange(false);
    else ws.scrollCenter();
    update();
  }

  // ---------- Board ----------
  const boardSelect = $("board-select");
  for (const [key, board] of Object.entries(ToyBuilder.catalog.boards)) {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = board.label;
    boardSelect.appendChild(option);
  }
  boardSelect.addEventListener("change", () => {
    ToyBuilder.board = boardSelect.value;
    update();
  });

  // ---------- Buttons ----------
  const select = $("example-select");
  for (const name of Object.keys(ToyBuilder.samples)) {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    select.appendChild(option);
  }
  select.addEventListener("change", () => {
    if (!select.value) return;
    if (ws.getAllBlocks(false).length === 0 || confirm(`Replace your blocks with the example "${select.value}"?`)) {
      load(ToyBuilder.samples[select.value], true);
      showMessage(`Opened the example "${select.value}".`, "ok");
    }
    select.value = "";
  });

  $("new-toy").addEventListener("click", () => {
    if (ws.getAllBlocks(false).length && !confirm("Start a new toy? Your blocks will be removed. (Download code.py first if you want to keep them.)")) return;
    ws.clear();
    update();
  });

  $("tidy-up").addEventListener("click", () => arrange(true));

  $("open-file").addEventListener("click", () => $("file-input").click());
  $("file-input").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      load(ToyBuilder.projectFromFileText(await file.text()));
      showMessage(`Opened ${file.name}.`, "ok");
    } catch (err) {
      showMessage(`Couldn't open ${file.name}: ${err.message}`, "error");
    }
  });

  $("download-code").addEventListener("click", () => {
    if (!latest) return;
    const blob = new Blob([latest.code], { type: "text/x-python" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "code.py";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showMessage("Downloaded code.py. Copy it to the CIRCUITPY drive.", "ok");
  });

  $("copy-code").addEventListener("click", async () => {
    if (!latest) return;
    try {
      await navigator.clipboard.writeText(latest.code);
      showMessage("Copied the code. Paste it into code.py on the CIRCUITPY drive.", "ok");
    } catch (err) {
      // Clipboard not available (some browsers block it for local files): select the code instead
      const range = document.createRange();
      range.selectNodeContents($("code"));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      showMessage("Your browser didn't allow copying. Use Download code.py instead.", "error");
    }
  });

  // ---------- Start: last session's blocks, or the first example ----------
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(AUTOSAVE_KEY) || "null"); } catch (e) { saved = null; }
  try {
    if (saved) load(saved);
    else load(ToyBuilder.samples[Object.keys(ToyBuilder.samples)[0]], true);
  } catch (err) {
    load(ToyBuilder.samples[Object.keys(ToyBuilder.samples)[0]], true);
  }
})();
