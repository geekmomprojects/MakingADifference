// Runs the Toy Code Builder page: sets up the block workspace, updates the
// generated code and the problem list as blocks change, and handles the
// buttons (new, open, examples, copy, save), the Add menus and Run mode.

(function () {
  const $ = (id) => document.getElementById(id);
  const AUTOSAVE_KEY = "toyBuilder.project";
  const FILE_NAME_KEY = "toyBuilder.fileName";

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
    $("code").innerHTML = shown.map((l, i) => `<span class="ln" data-line="${i}">${highlight(l) || " "}</span>`).join("");
    showSelectedLines(false);

    const list = $("problems");
    list.innerHTML = "";
    if (latest.problems.length === 0) {
      const li = document.createElement("li");
      li.className = "none";
      li.textContent = "No problems found. The toy is ready to save and run.";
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
    // A toy with problems can still be saved, to finish later; copying is
    // for running it, so it waits until the problems are fixed.
    $("copy-code").disabled = hasErrors;
    $("download-note").hidden = !hasErrors;

    $("files").innerHTML = latest.files.map((f) => `<li>${escapeHtml(f)}</li>`).join("");

    try { localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(ToyBuilder.saveProject(ws))); } catch (e) { /* storage not available */ }
    sendWiring();
  }

  // The selected block, or for a "use" oval, its action (or its group, for a
  // "use group" oval)
  function selectedTarget() {
    let b = Blockly.common.getSelected();
    if (b && (ToyBuilder.USE_TYPES.includes(b.type) || b.type === "use_group")) {
      const isGroup = b.type === "use_group";
      const name = b.getFieldValue(isGroup ? "GROUP" : "ACTION");
      b = ws.getAllBlocks(false).find((x) => (isGroup ? x.type === "group" : ToyBuilder.ACTION_TYPES.includes(x.type)) &&
        x.getFieldValue("NAME") === name) || null;
    }
    return b;
  }

  // Highlight the lines of code made by the selected block
  function showSelectedLines(scroll) {
    if (!latest) return;
    const b = selectedTarget();
    const id = b ? b.id : null;
    const pre = $("code");
    let first = null;
    for (const span of pre.children) {
      const on = id !== null && latest.lineBlocks[Number(span.dataset.line)] === id;
      span.classList.toggle("hl", on);
      if (on && !first) first = span;
    }
    if (scroll && first) {
      // Scroll the code (not the page) so the first highlighted line shows
      const top = first.offsetTop, margin = first.offsetHeight * 2;
      if (top < pre.scrollTop || top + first.offsetHeight > pre.scrollTop + pre.clientHeight) pre.scrollTop = Math.max(0, top - margin);
    }
  }
  ws.addChangeListener((e) => {
    if (e.type === Blockly.Events.SELECTED) { showSelectedLines(true); sendWiring(); }
  });

  // ---------- The wiring window ----------
  // A separate window (wiring.html) with a diagram of the Pico's pins and a
  // wiring list. The builder sends it the wiring after each change; clicking
  // a part there selects its block here.
  let wiringWindow = null;
  function sendWiring() {
    if (!wiringWindow || wiringWindow.closed || !latest) return;
    const board = ToyBuilder.getBoard();
    const target = selectedTarget();
    wiringWindow.postMessage({
      type: "toy-wiring", title: fileName,
      board: { label: board.label, header: board.header, power: board.power },
      wiring: latest.wiring,
      hasErrors: latest.problems.some((p) => p.level === "error"),
      selected: target ? target.id : null,
    }, "*");
  }
  window.addEventListener("message", (e) => {
    if (!wiringWindow || e.source !== wiringWindow || !e.data) return;
    if (e.data.type === "wiring-ready") sendWiring();
    if (e.data.type === "select-block") {
      const block = ws.getBlockById(e.data.id);
      if (block) { Blockly.common.setSelected(block); scrollIntoView(block); }
    }
  });
  $("wiring").addEventListener("click", () => {
    if (wiringWindow && !wiringWindow.closed) { wiringWindow.focus(); sendWiring(); return; }
    wiringWindow = window.open("wiring.html", "toyWiring", "width=900,height=950");
    if (!wiringWindow) showMessage("The browser blocked the wiring window. Allow pop-ups for this page, then click Wiring… again.", "error");
  });

  let pending = null;
  ws.addChangeListener((e) => {
    if (e.isUiEvent) return;
    syncRunMode();
    clearTimeout(pending);
    pending = setTimeout(update, 150);
  });

  // ---------- Columns ----------
  // The blocks go in columns, in the order a toy is designed:
  //   1. shared devices, then triggers under them   2. actions
  //   3. action groups on their own (and anything else)   4. how it runs
  // "Tidy up" puts every block in its column, keeping the blocks' top-to-
  // bottom order. New blocks are put at the end of their part of a column.
  const GAP = 28;            // between blocks in a column
  const COLUMN_GAP = 60;     // between columns
  function columnOf(b) {
    if (ToyBuilder.DEVICE_TYPES.includes(b.type) || ToyBuilder.TRIGGER_TYPES.includes(b.type)) return 0;
    if (ToyBuilder.ACTION_TYPES.includes(b.type)) return 1;
    if (b.type === "toy_run" || b.type === "game_run") return 3;
    return 2;
  }
  function rankInColumn(b) {
    if (ToyBuilder.DEVICE_TYPES.includes(b.type) || b.type === "group") return 0;
    return 1;
  }
  function arrange(byPosition) {
    // Blocks that changed shape recently are redrawn later; draw them now,
    // so their sizes are right.
    if (Blockly.renderManagement && Blockly.renderManagement.triggerQueuedRenders) Blockly.renderManagement.triggerQueuedRenders(ws);
    const tops = ws.getTopBlocks(!!byPosition);
    const columns = [[], [], [], []];
    for (const b of tops) columns[columnOf(b)].push(b);
    for (const c of [0, 2]) columns[c] = columns[c].map((b, i) => [b, i]).sort((p, q) => rankInColumn(p[0]) - rankInColumn(q[0]) || p[1] - q[1]).map((p) => p[0]);
    // Actions: by kind, in the Add action menu's order, then by name
    if (byPosition) {
      const kinds = ToyBuilder.addMenus.find((m) => m.id === "action").items.map((item) => item.type);
      const name = (b) => b.getFieldValue("NAME") || "";
      columns[1].sort((p, q) => kinds.indexOf(p.type) - kinds.indexOf(q.type) || name(p).localeCompare(name(q)));
    }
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
          y += size.height + GAP;
          widest = Math.max(widest, size.width);
        }
        x += widest + COLUMN_GAP;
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

  // A top block's position and size
  function boxOf(b) {
    const xy = b.getRelativeToSurfaceXY();
    const size = b.getHeightWidth();
    return { block: b, x: xy.x, y: xy.y, w: size.width, h: size.height };
  }

  // Put a new block in its column, below the blocks of the same kind (a new
  // device goes below the other devices, so triggers below them move down).
  // Columns to the right move over if the block is wider than its column.
  function placeInColumn(block) {
    if (Blockly.renderManagement && Blockly.renderManagement.triggerQueuedRenders) Blockly.renderManagement.triggerQueuedRenders(ws);
    const col = columnOf(block);
    const rank = rankInColumn(block);
    const others = ws.getTopBlocks(false).filter((b) => b !== block).map(boxOf);
    const size = block.getHeightWidth();
    const same = others.filter((o) => columnOf(o.block) === col);
    let x, y;
    if (same.length) {
      x = Math.min(...same.map((o) => o.x));
      const above = same.filter((o) => rankInColumn(o.block) <= rank);
      const below = same.filter((o) => rankInColumn(o.block) > rank);
      y = above.length ? Math.max(...above.map((o) => o.y + o.h)) + GAP : Math.min(...below.map((o) => o.y));
      const lowest = below.filter((o) => o.y >= y - GAP);
      if (lowest.length) {
        const shift = y + size.height + GAP - Math.min(...lowest.map((o) => o.y));
        if (shift > 0) lowest.forEach((o) => o.block.moveBy(0, shift));
      }
    } else {
      const left = others.filter((o) => columnOf(o.block) < col);
      x = left.length ? Math.max(...left.map((o) => o.x + o.w)) + COLUMN_GAP : 20;
      y = others.length ? Math.min(...others.map((o) => o.y)) : 20;
    }
    const right = others.filter((o) => columnOf(o.block) > col);
    if (right.length) {
      const shift = x + size.width + COLUMN_GAP - Math.min(...right.map((o) => o.x));
      if (shift > 0) right.forEach((o) => o.block.moveBy(shift, 0));
    }
    const now = block.getRelativeToSurfaceXY();
    block.moveBy(x - now.x, y - now.y);
  }

  // When a block gets taller (a group added with a trigger's (+)), move the
  // blocks under it down, so they don't overlap
  ToyBuilder.onBlockGrew = function (block, oldHeight) {
    const b = boxOf(block);
    const grew = b.h - oldHeight;
    if (grew <= 0) return;
    for (const o of ws.getTopBlocks(false).filter((t) => t !== block).map(boxOf)) {
      const sideBySide = o.x < b.x + b.w && o.x + o.w > b.x;
      if (sideBySide && o.y >= b.y + oldHeight - 1) o.block.moveBy(0, grew);
    }
  };

  // Scroll just enough to show the whole block (or its top left, if it's
  // bigger than the window)
  function scrollIntoView(block) {
    const view = ws.getMetricsManager().getViewMetrics(true);
    const b = boxOf(block);
    const margin = 30 / ws.scale;
    let left = view.left, top = view.top;
    if (b.x < view.left + margin || b.x + b.w > view.left + view.width - margin) {
      left = b.w + 2 * margin > view.width ? b.x - margin : Math.min(b.x - margin, Math.max(view.left, b.x + b.w + margin - view.width));
    }
    if (b.y < view.top + margin || b.y + b.h > view.top + view.height - margin) {
      top = b.h + 2 * margin > view.height ? b.y - margin : Math.min(b.y - margin, Math.max(view.top, b.y + b.h + margin - view.height));
    }
    if (left !== view.left || top !== view.top) ws.scroll(-left * ws.scale, -top * ws.scale);
  }

  // ---------- The Add menus ----------
  // Choosing an item adds its block straight away, in its column, and selects it
  function addBlock(type) {
    let block;
    Blockly.Events.setGroup(true);      // one step to undo
    try {
      block = ws.newBlock(type);
      block.initSvg();
      ToyBuilder.setUpNewBlock(block);
      block.render();
      placeInColumn(block);
    } finally {
      Blockly.Events.setGroup(false);
    }
    Blockly.common.setSelected(block);
    scrollIntoView(block);
    return block;
  }
  ToyBuilder.addBlock = addBlock;

  const addBar = $("add-menus");
  const closeMenus = (except) => addBar.querySelectorAll("details[open]").forEach((d) => { if (d !== except) d.open = false; });
  for (const menu of ToyBuilder.addMenus) {
    const details = document.createElement("details");
    details.className = "add-menu";
    details.style.setProperty("--menu-colour", menu.colour);
    const summary = document.createElement("summary");
    summary.textContent = menu.label;
    const list = document.createElement("div");
    list.className = "add-menu-list";
    list.setAttribute("role", "menu");
    for (const item of menu.items) {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.dataset.type = item.type;
      button.textContent = item.label;
      button.addEventListener("click", () => { details.open = false; addBlock(item.type); });
      list.appendChild(button);
    }
    details.addEventListener("toggle", () => { if (details.open) closeMenus(details); });
    details.append(summary, list);
    addBar.appendChild(details);
  }
  // Clicking anywhere else, or Escape, closes an open menu
  document.addEventListener("pointerdown", (e) => { if (!addBar.contains(e.target)) closeMenus(null); });
  document.addEventListener("keydown", (e) => {
    const open = addBar.querySelector("details[open]");
    if (e.key === "Escape" && open) { open.open = false; open.querySelector("summary").focus(); }
  });

  // ---------- Run mode ----------
  // There's always exactly one run block: Toy or InstructionGame
  const runSelect = $("run-mode");
  const runBlocks = () => ws.getTopBlocks(false).filter((b) => b.type === "toy_run" || b.type === "game_run");
  function syncRunMode() {
    const runs = runBlocks();
    // Only an edited file can have two run blocks: then either one can be deleted
    for (const r of runs) if (r.isOwnDeletable() !== (runs.length > 1)) r.setDeletable(runs.length > 1);
    const run = runs[0];
    runSelect.value = run && run.type === "game_run" ? "game_run" : "toy_run";
  }
  // A toy without a run block (a new toy, or one saved before there was Run mode) gets a Toy block
  function ensureRunBlock() {
    if (runBlocks().length) return;
    Blockly.Events.disable();             // not something to undo
    try {
      const run = ws.newBlock("toy_run");
      run.initSvg();
      run.render();
      placeInColumn(run);
    } finally {
      Blockly.Events.enable();
    }
  }
  runSelect.addEventListener("change", () => {
    const want = runSelect.value;
    const existing = runBlocks();
    if (existing.length === 1 && existing[0].type === want) return;
    let block;
    const freed = [];
    Blockly.Events.setGroup(true);
    try {
      const at = existing.length ? existing[0].getRelativeToSurfaceXY() : null;
      for (const old of existing) {
        // The game's wrong_answer_group and reward groups stay, on their own.
        // (A "use group" block is only a reference to a shared group, so it goes.)
        const inputs = ["WRONG", ...(old.streakCount ? old.streakRows().map((n, i) => "STREAK" + i) : [])];
        for (const input of inputs) {
          const g = old.getInputTargetBlock(input);
          if (g && g.type === "group") { g.unplug(); freed.push(g); }
        }
        old.dispose(false);
      }
      block = ws.newBlock(want);
      block.initSvg();
      ToyBuilder.setUpNewBlock(block);
      block.render();
      if (at) block.moveTo(at); else placeInColumn(block);
      for (const g of freed) placeInColumn(g);
    } finally {
      Blockly.Events.setGroup(false);
    }
    Blockly.common.setSelected(block);
    scrollIntoView(block);
    if (freed.length) {
      const names = freed.map((g) => g.getFieldValue("NAME"));
      showMessage(names.length === 1
        ? `The game's group ${names[0]} is now on its own. Delete it if you don't need it.`
        : `The game's groups ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} are now on their own. Delete them if you don't need them.`);
    }
  });

  // The file the toy is saved as: the name of the file it was opened from, or
  // code.py for a new toy or an example
  let fileName = "code.py";
  function setFileName(name) {
    fileName = name || "code.py";
    $("code-title").textContent = fileName;
    sendWiring();
    try { localStorage.setItem(FILE_NAME_KEY, fileName); } catch (e) { /* storage not available */ }
  }

  function load(project, isExample) {
    ToyBuilder.loadProject(ws, project);
    $("board-select").value = ToyBuilder.board;
    ensureRunBlock();
    if (isExample) arrange(false);
    else ws.scrollCenter();
    syncRunMode();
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
      setFileName("code.py");
      showMessage(`Opened the example "${select.value}".`, "ok");
    }
    select.value = "";
  });

  $("new-toy").addEventListener("click", () => {
    if (ws.getAllBlocks(false).length && !confirm("Start a new toy? Your blocks will be removed. (Save first if you want to keep them.)")) return;
    ws.clear();
    setFileName("code.py");
    ensureRunBlock();
    syncRunMode();
    update();
  });

  $("tidy-up").addEventListener("click", () => arrange(true));

  $("open-file").addEventListener("click", () => $("file-input").click());
  $("file-input").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      load(ToyBuilder.projectFromFileText(text));
      // Values changed by hand in the code come back into the blocks
      const edits = ToyBuilder.readCodeEdits(ws, text);
      if (edits.applied.length) update();
      setFileName(file.name);
      const n = edits.applied.length;
      showMessage(`Opened ${file.name}.${n ? ` ${n === 1 ? "1 change" : `${n} changes`} made to the code came back into the blocks.` : ""}`, "ok");
      if (edits.edited) showCodeEdits(file.name, edits);
    } catch (err) {
      showMessage(`Couldn't open ${file.name}: ${err.message}`, "error");
    }
  });

  // After opening a file whose code was changed by hand: what came back into
  // the blocks, and what couldn't
  function showCodeEdits(name, edits) {
    const parts = [];
    if (edits.applied.length) parts.push(`These changes made to the code in ${name} are now in the blocks:\n` + edits.applied.map((t) => "• " + t).join("\n"));
    if (edits.skipped.length) parts.push("These changes couldn't come back into the blocks, so the blocks keep what they had:\n" + edits.skipped.map((t) => "• " + t).join("\n"));
    if (!edits.applied.length && !edits.skipped.length) parts.push(`The code in ${name} was changed, but only in ways that don't change the toy (like spacing or comments).`);
    if (edits.olderBuilder) parts.push("This file was saved by an earlier version of the Toy Code Builder, so some of these differences may come from the builder, not from changes to the code.");
    if (edits.applied.length) parts.push("Save the toy to keep these changes in the file. Undo (Ctrl+Z) puts the blocks back as they were saved.");
    else if (edits.skipped.length) parts.push("To keep the changes listed above, make them in the blocks, then save.");
    ToyBuilder.showInfo("Changes made to the code", parts.join("\n\n"));
  }

  // Save: in browsers with a Save dialog (Chrome, Edge), choose the name and
  // folder there, even the CIRCUITPY drive. Others ask for the name and
  // download the file.
  $("download-code").addEventListener("click", async () => {
    if (!latest) return;
    let code = latest.code;
    const errors = latest.problems.filter((p) => p.level === "error").length;
    if (errors) {
      const what = errors === 1 ? "1 problem" : `${errors} problems`;
      if (!confirm(`This toy still has ${what} marked “Fix”, so it may not work on the Pico yet. Save it anyway, to finish later?`)) return;
      code = "# NOT FINISHED: this toy still has problems to fix, so it may not work yet.\n" +
        "# Open this file in the Toy Code Builder to see the problems and finish it.\n" + code;
    }
    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({ suggestedName: fileName,
          types: [{ description: "Python file", accept: { "text/x-python": [".py"] } }] });
        const writable = await handle.createWritable();
        await writable.write(code);
        await writable.close();
        setFileName(handle.name);
        showMessage(`Saved ${handle.name}.`, "ok");
      } catch (err) {
        if (err.name !== "AbortError") showMessage(`Couldn't save the file: ${err.message}`, "error");
      }
      return;
    }
    let name = prompt("Save as:", fileName);
    if (name === null) return;
    name = name.trim() || "code.py";
    if (!/\.py$/i.test(name)) name += ".py";
    const blob = new Blob([code], { type: "text/x-python" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setFileName(name);
    showMessage(`Downloaded ${name}. Copy it to the CIRCUITPY drive.`, "ok");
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
      showMessage("Your browser didn't allow copying. Use Save instead.", "error");
    }
  });

  // ---------- Start: last session's blocks, or the first example ----------
  let saved = null, savedName = null;
  try { saved = JSON.parse(localStorage.getItem(AUTOSAVE_KEY) || "null"); } catch (e) { saved = null; }
  try { savedName = localStorage.getItem(FILE_NAME_KEY); } catch (e) { savedName = null; }
  try {
    if (saved) { load(saved); setFileName(savedName); }
    else { load(ToyBuilder.samples[Object.keys(ToyBuilder.samples)[0]], true); setFileName("code.py"); }
  } catch (err) {
    load(ToyBuilder.samples[Object.keys(ToyBuilder.samples)[0]], true);
    setFileName("code.py");
  }
})();
