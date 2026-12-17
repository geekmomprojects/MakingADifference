// Brings values changed by hand in a code.py back into the blocks.
//
// Students may change code.py on the Pico (a pin, a colour, a speed) to try
// things out. When the file is opened in the builder, the blocks come from the
// project line at the end of the file; then ToyBuilder.readCodeEdits compares
// the rest of the file with the code those blocks make, and puts changed values
// back into the blocks.
//
// Only values come back: pins, numbers, colours, track lists of the same
// length, tag IDs, the optional settings, and which device, trigger or target
// a block picks. Lines that were added, taken out or changed in other ways
// (a new action, a different animation class, an action added to a group) are
// reported instead, and the blocks keep what they had.
//
// After putting values back, the code is made again and each changed line is
// checked against the file. If a line doesn't match (a pin the builder doesn't
// offer, a number out of range), its values are put back as they were and it's
// reported. So the blocks either match the file, or stay as they were.
//
// ToyBuilder.codeFingerprint(code) gives a short fingerprint of the code
// (ignoring comments and spacing). The builder stores it in the project line,
// so a file that hasn't been changed is recognised straight away.

(function (root) {
  const ToyBuilder = root.ToyBuilder || (root.ToyBuilder = {});

  // ---------- Reading Python: the shapes the builder writes ----------

  // Tokens: { type: "name" | "num" | "str" | "op" | "nl", value, line }
  // Comments and spaces are dropped. "nl" ends a statement (newlines inside
  // brackets don't).
  function tokenize(text) {
    const tokens = [];
    let i = 0, line = 1, depth = 0;
    const push = (type, value) => tokens.push({ type, value, line });
    while (i < text.length) {
      const ch = text[i];
      if (ch === "\n") {
        if (depth === 0 && tokens.length && tokens[tokens.length - 1].type !== "nl") push("nl", "");
        line++; i++; continue;
      }
      if (ch === " " || ch === "\t" || ch === "\r" || ch === "\f") { i++; continue; }
      if (ch === "\\" && (text[i + 1] === "\n" || text[i + 1] === "\r")) { i++; continue; }   // line continues
      if (ch === "#") { while (i < text.length && text[i] !== "\n") i++; continue; }
      if (ch === '"' || ch === "'") {
        const triple = text.substr(i, 3) === ch.repeat(3);
        const end = triple ? ch.repeat(3) : ch;
        let j = i + end.length, value = "";
        while (j < text.length && text.substr(j, end.length) !== end) {
          if (text[j] === "\\" && j + 1 < text.length) {
            const e = text[j + 1];
            value += { n: "\n", t: "\t", "\\": "\\", "'": "'", '"': '"' }[e] !== undefined ? { n: "\n", t: "\t", "\\": "\\", "'": "'", '"': '"' }[e] : "\\" + e;
            j += 2; continue;
          }
          if (text[j] === "\n") line++;
          value += text[j]; j++;
        }
        push("str", value);
        i = j + end.length; continue;
      }
      const num = /^(0[xX][0-9a-fA-F_]+|(\d[\d_]*\.?[\d_]*|\.\d[\d_]*)([eE][+-]?\d+)?)/.exec(text.slice(i, i + 64));
      if (num && /[\d.]/.test(ch) && !(ch === "." && !/\d/.test(text[i + 1] || ""))) {
        push("num", num[0]); i += num[0].length; continue;
      }
      const name = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(i, i + 200));
      if (name) { push("name", name[0]); i += name[0].length; continue; }
      // "..." is where an unfinished toy hasn't picked something yet (player=...)
      if (text.startsWith("...", i)) { push("name", "..."); i += 3; continue; }
      const op = ["**", "//", "==", "!=", "<=", ">=", "->", "+=", "-=", "*=", "/="].find((o) => text.startsWith(o, i)) || ch;
      if ("([{".includes(op)) depth++;
      if (")]}".includes(op)) depth = Math.max(0, depth - 1);
      push("op", op); i += op.length;
    }
    if (tokens.length && tokens[tokens.length - 1].type !== "nl") push("nl", "");
    return tokens;
  }

  const numberValue = (text) => {
    const n = Number(String(text).replace(/_/g, ""));
    return Number.isFinite(n) ? n : null;
  };

  // Expression nodes:
  //   { t: "num", v } { t: "str", v } { t: "name", v: "board.GP2" }
  //   { t: "call", f: "neopixel.NeoPixel", args: [node], kw: [[name, node]] }
  //   { t: "tuple" | "list", items: [node] }  { t: "dict", entries: [[node, node]] }
  //   { t: "raw", text }: anything else (like 2 ** 15), kept as text
  function Parser(tokens) {
    let pos = 0;
    const peek = (k = 0) => tokens[pos + k] || { type: "nl", value: "" };
    const isOp = (value, k = 0) => peek(k).type === "op" && peek(k).value === value;
    const DELIMITERS = new Set([",", ")", "]", "}", ":", "="]);
    const atDelimiter = () => peek().type === "nl" || (peek().type === "op" && DELIMITERS.has(peek().value));

    function list(close) {
      const items = [];
      while (!isOp(close)) {
        if (peek().type === "nl") throw new Error("unclosed bracket");
        items.push(expr());
        if (isOp(",")) pos++; else break;
      }
      if (!isOp(close)) throw new Error("expected " + close);
      pos++;
      return items;
    }

    function atom() {
      const tok = peek();
      if (tok.type === "num") { pos++; const v = numberValue(tok.value); return v === null ? { t: "raw", text: tok.value } : { t: "num", v }; }
      if (tok.type === "str") {
        let v = "";
        while (peek().type === "str") v += tokens[pos++].value;     // "a" "b" is one string
        return { t: "str", v };
      }
      if (tok.type === "op" && (tok.value === "-" || tok.value === "+") && peek(1).type === "num") {
        pos++;
        const inner = atom();
        if (inner.t === "num") return { t: "num", v: tok.value === "-" ? -inner.v : inner.v };
        return { t: "raw", text: tok.value + toText(inner) };
      }
      if (tok.type === "name") {
        pos++;
        let v = tok.value;
        while (isOp(".") && peek(1).type === "name") { v += "." + peek(1).value; pos += 2; }
        let node = { t: "name", v };
        if (isOp("(")) {
          pos++;
          const args = [], kw = [];
          while (!isOp(")")) {
            if (peek().type === "nl") throw new Error("unclosed bracket");
            if (peek().type === "name" && isOp("=", 1)) {
              const k = peek().value;
              pos += 2;
              kw.push([k, expr()]);
            } else {
              if (kw.length) throw new Error("a value after a keyword argument");
              args.push(expr());
            }
            if (isOp(",")) pos++; else break;
          }
          if (!isOp(")")) throw new Error("expected )");
          pos++;
          node = { t: "call", f: v, args, kw };
        }
        return node;
      }
      if (isOp("(")) {
        pos++;
        if (isOp(")")) { pos++; return { t: "tuple", items: [] }; }
        const first = expr();
        if (isOp(")")) { pos++; return first; }                  // just brackets
        if (!isOp(",")) throw new Error("expected , or )");
        pos++;
        return { t: "tuple", items: [first, ...list(")")] };
      }
      if (isOp("[")) { pos++; return { t: "list", items: list("]") }; }
      if (isOp("{")) {
        pos++;
        const entries = [];
        while (!isOp("}")) {
          if (peek().type === "nl") throw new Error("unclosed bracket");
          const k = expr();
          if (!isOp(":")) throw new Error("expected :");
          pos++;
          entries.push([k, expr()]);
          if (isOp(",")) pos++; else break;
        }
        if (!isOp("}")) throw new Error("expected }");
        pos++;
        return { t: "dict", entries };
      }
      throw new Error("unexpected " + (tok.value || "end of line"));
    }

    // An expression: an atom, or (with operators after it) raw text
    function expr() {
      const start = pos;
      const node = atom();
      if (atDelimiter()) return node;
      // Something more, like ** 15: keep the whole expression as text
      let depth = 0;
      while (peek().type !== "nl") {
        const t = peek();
        if (t.type === "op" && "([{".includes(t.value)) depth++;
        else if (t.type === "op" && ")]}".includes(t.value)) { if (depth === 0) break; depth--; }
        else if (depth === 0 && t.type === "op" && DELIMITERS.has(t.value)) break;
        pos++;
      }
      return { t: "raw", text: tokens.slice(start, pos).map((t) => (t.type === "str" ? JSON.stringify(t.value) : t.value)).join(" ") };
    }

    return { expr, peek, isOp, done: () => peek().type === "nl", get pos() { return pos; } };
  }

  // Python text for a node. Canonical text (sorted keywords, one spacing) is
  // used to compare lines; natural text is shown to people.
  function toText(node, canonical) {
    const t = (n) => toText(n, canonical);
    switch (node.t) {
      case "num": return String(node.v);
      case "str": return JSON.stringify(node.v);
      case "name": return node.v;
      case "raw": return node.text;
      case "tuple": return `(${node.items.map(t).join(", ")}${node.items.length === 1 ? "," : ""})`;
      case "list": return `[${node.items.map(t).join(", ")}]`;
      case "dict": return `{${node.entries.map(([k, v]) => `${t(k)}: ${t(v)}`).join(", ")}}`;
      case "call": {
        const kw = node.kw.map(([k, v]) => `${k}=${t(v)}`);
        if (canonical) kw.sort();
        return `${node.f}(${[...node.args.map(t), ...kw].join(", ")})`;
      }
    }
    return "?";
  }
  const canon = (node) => toText(node, true);
  const show = (node) => (node ? toText(node, false) : "(nothing)");

  // The statements in a file: [{ line, key, node, text }]
  //   key: "=name" for  name = ...,  "set_data:name" for  name.set_data("target", ...),
  //        "import" for imports, otherwise the statement's canonical text
  function statements(text) {
    const tokens = tokenize(text);
    const rawLines = String(text).split(/\r?\n/);
    const list = [];
    let start = 0;
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type !== "nl") continue;
      const toks = tokens.slice(start, i + 1);
      start = i + 1;
      if (toks.length <= 1) continue;
      const line = toks[0].line;
      const source = toks.slice(0, -1).map((t) => (t.type === "str" ? JSON.stringify(t.value) : t.value)).join(" ");
      // The statement's first line as it's written, for messages
      const firstLine = (rawLines[line - 1] || "").replace(/\s+#.*$/, "").trim();
      const shown = firstLine.length > 70 ? firstLine.slice(0, 70) + "…" : firstLine;
      if (toks[0].type === "name" && (toks[0].value === "import" || toks[0].value === "from")) {
        list.push({ line, key: "import", node: null, text: source, shown });
        continue;
      }
      const p = Parser(toks);
      try {
        if (toks[0].type === "name" && toks[1].type === "op" && toks[1].value === "=") {
          const parser = Parser(toks.slice(2));
          const node = parser.expr();
          if (!parser.done()) throw new Error("more after the value");
          list.push({ line, key: "=" + toks[0].value, target: toks[0].value, node, text: source, shown });
          continue;
        }
        const node = p.expr();
        if (!p.done()) throw new Error("more after the statement");
        if (node.t === "call" && /\.set_data$/.test(node.f) && node.args[0] && node.args[0].t === "str" && node.args[0].v === "target") {
          list.push({ line, key: "set_data:" + node.f.replace(/\.set_data$/, ""), node, text: source, shown });
        } else {
          list.push({ line, key: canon(node), node, text: source, shown });
        }
      } catch (e) {
        list.push({ line, key: "?" + source, node: { t: "raw", text: source }, text: source, shown, unreadable: e.message });
      }
    }
    return list;
  }

  // A short fingerprint of the code: statements only, so comments and spacing don't count
  function fingerprint(stmts) {
    const text = stmts.map((s) => (s.node ? `${s.key} ${canon(s.node)}` : s.text)).join("\n");
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, "0");
  }
  ToyBuilder.codeFingerprint = (code) => fingerprint(statements(code));

  // ---------- Which block field each value in the code comes from ----------

  // Hardware settings ("BUTTON_A_PIN = board.GP2"): the part of the name after
  // the block's name, and the field (and the part of a "GP8,GP9" field) it sets
  const SETTING_FIELDS = {
    hw_mp3:           { TX_PIN: ["UART", 0], RX_PIN: ["UART", 1] },
    hw_strip:         { PIN: ["PIN"], NUM_PIXELS: ["COUNT", null, "num"] },
    hw_servo:         { PIN: ["PIN"] },
    hw_spi:           { SCK_PIN: ["PINS", 0], MOSI_PIN: ["PINS", 1], MISO_PIN: ["PINS", 2] },
    trigger_rfid:     { RST_PIN: ["RST_PIN"], CS_PIN: ["CS_PIN"] },
    act_led:          { PIN: ["PIN"] },
    trigger_ping:     { TRIG_PIN: ["TRIG"], ECHO_PIN: ["ECHO"] },
    trigger_joystick: { UP_PIN: ["UP_PIN"], DOWN_PIN: ["DOWN_PIN"], LEFT_PIN: ["LEFT_PIN"], RIGHT_PIN: ["RIGHT_PIN"] },
  };
  const settingFields = (type) => SETTING_FIELDS[type] || (ToyBuilder.catalog.triggers[type] ? { PIN: ["PIN"] } : {});

  // Turning a value in the code into a field value. Each returns { value } or { reason }.
  const KINDS = {
    num: (n, what) => (n.t === "num" ? { value: n.v } : { reason: `${what} needs to be a number` }),
    ref: (n, what) => (n.t === "name" && !n.v.includes(".") ? { value: n.v } : { reason: `${what} needs to be the name of something in the toy` }),
    pin: (n, what) => (n.t === "name" && /^board\.[A-Za-z0-9_]+$/.test(n.v) ? { value: n.v.slice("board.".length) } : { reason: `${what} needs to be a pin, like board.GP2` }),
    // An optional setting: True / False, or a number
    opt: (n, what) => (n.t === "name" && (n.v === "True" || n.v === "False") ? { value: n.v }
      : n.t === "num" ? { value: String(n.v) } : { reason: `${what} needs to be True, False or a number` }),
  };

  // ---------- Comparing a statement in the file with the builder's ----------
  //
  // Each reader returns { changes: [{ field, value, what, from, to }], reasons: [text] }.
  // A change names a block field and the value the file wants in it; `what`,
  // `from` and `to` describe it in the code's words. A reason is a difference
  // that can't come back.

  function result() { return { changes: [], reasons: [] }; }

  // Compare two calls, keyword by keyword:
  //   spec.kw[name] = { field, kind, def }  or  (fileNode, genNode, out) => void
  //   spec.args[i]  = the same, for positional arguments
  function compareCall(g, f, spec, out) {
    if (f.t !== "call") { out.reasons.push(`it's no longer ${g.f}(...)`); return; }
    if (f.f !== g.f) { out.reasons.push(`${f.f} is used instead of ${g.f}. Change it in the block instead`); return; }
    const specArgs = spec.args || [];
    if (f.args.length !== g.args.length && !spec.restArgs) {
      out.reasons.push(`${g.f}(...) has ${f.args.length > g.args.length ? "more" : "fewer"} values than before. Add or remove them in the block instead`);
      return;
    }
    g.args.forEach((ga, i) => {
      const fa = f.args[i];
      if (spec.restArgs && i >= specArgs.length) return;
      if (fa && canon(fa) === canon(ga)) return;
      compareValue(specArgs[i], fa, ga, (specArgs[i] && specArgs[i].what) || `${g.f}(...)'s value ${i + 1}`, out);
    });
    if (spec.restArgs) spec.restArgs(f, g, out);
    if (spec.restKw) return;                    // the keywords were handled with the rest
    const gkw = new Map(g.kw), fkw = new Map(f.kw);
    if (fkw.size !== f.kw.length) { out.reasons.push("a setting is written twice"); return; }
    for (const k of new Set([...gkw.keys(), ...fkw.keys()])) {
      const gv = gkw.get(k), fv = fkw.get(k);
      if (gv && fv && canon(gv) === canon(fv)) continue;
      const s = (spec.kw || {})[k];
      if (!s) {
        out.reasons.push(!gv ? `${k}=${show(fv)} was added, and the block has no ${k}`
          : !fv ? `${k} was taken out, and the block needs it` : `${k} can't be changed in the code. Change it in the block instead`);
        continue;
      }
      compareValue(s, fv, gv, k, out);
    }
  }

  // One value: a spec { field, kind, def }, or a function for anything more
  function compareValue(s, fv, gv, what, out) {
    if (!s) { out.reasons.push(`${what} can't be changed in the code. Change it in the block instead`); return; }
    if (typeof s === "function") { s(fv, gv, out, what); return; }
    let value;
    if (!fv) {
      if (s.def === undefined) { out.reasons.push(`${what} was taken out, and the block needs it`); return; }
      value = s.def;                    // taken out: the library's default
    } else {
      const r = KINDS[s.kind](fv, what);
      if (r.reason) { out.reasons.push(r.reason); return; }
      value = r.value;
    }
    out.changes.push({ field: s.field, value, what, from: show(gv), to: fv ? show(fv) : `${show({ t: "raw", text: String(s.def) })} (taken out)` });
  }

  // A list of numbers whose items are fields FIELD0, FIELD1, ... (same length only)
  const numberList = (prefix) => (fv, gv, out, what) => {
    if (!fv || fv.t !== "list") { out.reasons.push(`${what} needs to be a list, like [1, 2]`); return; }
    if (fv.items.length !== gv.items.length) { out.reasons.push(`${what} has a different number of items. Add or remove tracks in the block instead`); return; }
    fv.items.forEach((item, i) => {
      if (canon(item) === canon(gv.items[i])) return;
      if (item.t !== "num") { out.reasons.push(`${what} item ${i + 1} needs to be a number`); return; }
      out.changes.push({ field: prefix + i, value: item.v, what: `${what} item ${i + 1}`, from: show(gv.items[i]), to: show(item) });
    });
  };

  // The optional settings a block keeps behind (+), as keyword specs
  function optionalKw(block, only) {
    const kw = {};
    for (const s of block.optionalSpecs || []) {
      if (only && !only(s)) continue;
      kw[s.label] = { field: s.name, kind: block.getField(s.name) instanceof Blockly.FieldNumber ? "num" : "opt", def: s.def };
    }
    return kw;
  }

  // What each kind of block's line can have changed. `block` is the block
  // that made the line; g and f are the builder's line and the file's line.
  const READERS = {
    hw_strip: (block) => ({ kw: { brightness: { field: "BRIGHTNESS", kind: "num" } } }),
    hw_subset: () => ({ kw: { pixel_object: { field: "DEVICE", kind: "ref" }, start: { field: "START", kind: "num" }, end: { field: "END", kind: "num" } } }),
    act_sound: (block) => ({ args: [], kw: Object.assign({ player: { field: "DEVICE", kind: "ref" }, track_num: { field: "TRACK", kind: "num" } }, optionalKw(block)) }),
    act_sequence: () => ({ kw: { player: { field: "DEVICE", kind: "ref" }, track_list: numberList("TRACK"), duration_list: numberList("SECONDS") } }),
    act_animation: (block) => {
      const pattern = block.getFieldValue("PATTERN");
      const info = ToyBuilder.catalog.animations[pattern] || { options: [] };
      const inner = { pixel_object: { field: "DEVICE", kind: "ref" } };
      if (info.speed) inner.speed = { field: "SPEED", kind: "num" };
      if (info.colour) inner.color = colourSpec;
      Object.assign(inner, optionalKw(block, (s) => !s.applies || s.applies(block)));
      return { kw: { animation: (fv, gv, out) => { if (!fv) out.reasons.push("animation was taken out"); else compareCall(gv, fv, { kw: inner }, out); } } };
    },
    act_custom_animation: () => ({
      kw: { animation: (fv, gv, out) => {
        if (!fv) { out.reasons.push("animation was taken out"); return; }
        compareCall(gv, fv, {
          args: [{ field: "DEVICE", kind: "ref" }],
          // Everything after the LED strip is the block's typed-in arguments
          restArgs: (f, g, o) => {
            const rest = (n) => [...n.args.slice(1).map((a) => toText(a)), ...n.kw.map(([k, v]) => `${k}=${toText(v)}`)].join(", ");
            const restCanon = (n) => [...n.args.slice(1).map(canon), ...n.kw.map(([k, v]) => `${k}=${canon(v)}`).sort()].join(", ");
            if (restCanon(f) !== restCanon(g)) o.changes.push({ field: "ARGS", value: rest(f), what: `${g.f}'s settings`, from: rest(g), to: rest(f) });
          },
          restKw: true,
        }, out);
      } },
    }),
    act_servo: () => ({ args: [null], kw: { servo_obj: { field: "DEVICE", kind: "ref" }, start_angle: { field: "START", kind: "num" },
      end_angle: { field: "END", kind: "num" }, period: { field: "PERIOD", kind: "num" } } }),
    group: () => ({ args: [{ field: "SECONDS", kind: "num", what: "duration" }], restArgs: (f, g, out) => {
      const names = (n) => n.args.slice(1).map(canon).join(", ");
      if (names(f) !== names(g)) out.reasons.push("the group's actions changed. Add or take out actions in the block instead");
    } }),
    game_run: () => ({ kw: { instruction_trigger: { field: "INSTRUCTIONS", kind: "ref" }, streak_rewards: streakRewards } }),
  };
  // Triggers: the name, pins (in the settings), lists of groups and the RFID
  // reader's tags must stay; the other settings can change
  function triggerReader(block) {
    const kw = optionalKw(block);
    if (block.type === "trigger_ping") kw.cutoff_distance = { field: "CUTOFF", kind: "num" };
    if (block.type === "trigger_rfid") {
      kw.spi = { field: "DEVICE", kind: "ref" };
      kw.tags = (fv, gv, out) => {
        if (!fv || fv.t !== "dict" || !gv || gv.t !== "dict") { out.reasons.push("the tags changed. Add or remove tags in the block instead"); return; }
        const names = (d) => d.entries.map(([k]) => canon(k)).join(", ");
        if (names(fv) !== names(gv)) { out.reasons.push("the tag names changed. Add, remove or rename tags in the block instead"); return; }
        fv.entries.forEach(([k, v], i) => {
          const old = gv.entries[i][1];
          if (canon(v) === canon(old)) return;
          if (v.t !== "list" || v.items.some((id) => id.t !== "str")) { out.reasons.push(`the IDs for tag ${show(k)} need to be a list of strings, like ["92F88AEE"]`); return; }
          // Tag IDs are kept in capitals, as the reader reports them
          const ids = v.items.map((id) => id.v.toUpperCase().replace(/[^0-9A-F]/g, "")).filter(Boolean).join(", ");
          out.changes.push({ field: "TAGIDS" + i, value: ids, what: `tag ${show(k)}'s IDs`, from: show(old),
            to: show({ t: "list", items: ids.split(", ").filter(Boolean).map((id) => ({ t: "str", v: id })) }) });
        });
      };
    }
    return { args: [null], kw };
  }

  // The game's streak rewards: {3: well_done, 7: amazing}. The numbers can
  // change; the rewards and their groups stay (change those in the block).
  function streakRewards(fv, gv, out) {
    const what = "streak_rewards";
    if (!fv || fv.t !== "dict" || !gv || gv.t !== "dict") { out.reasons.push("streak_rewards changed. Add or remove rewards in the block instead"); return; }
    const groups = (d) => d.entries.map(([, v]) => canon(v)).join(", ");
    if (groups(fv) !== groups(gv)) { out.reasons.push("the reward groups changed. Change them in the block instead"); return; }
    fv.entries.forEach(([k], i) => {
      const old = gv.entries[i][0];
      if (canon(k) === canon(old)) return;
      if (k.t !== "num" || !Number.isInteger(k.v) || k.v < 1 || k.v > 99) { out.reasons.push(`${what}: ${show(k)} needs to be a whole number from 1 to 99`); return; }
      out.changes.push({ field: "STREAKCOUNT" + i, value: k.v, what: `the reward group for ${show(old)} in a row`, from: show(old), to: show(k) });
    });
  }

  // Colour: (red, green, blue)
  function colourSpec(fv, gv, out, what) {
    if (!fv || fv.t !== "tuple" || fv.items.length !== 3 || fv.items.some((n) => n.t !== "num")) {
      out.reasons.push(`${what} needs to be three numbers, like (255, 0, 0)`);
      return;
    }
    ["R", "G", "B"].forEach((c, i) => out.changes.push({ field: "COLOUR_" + c, value: fv.items[i].v, what, from: show(gv), to: show(fv), quiet: i > 0 }));
  }

  // Compare one statement of the builder's (g) with the file's (f).
  // `block` made the builder's line.
  function compareStatement(g, f, block) {
    const out = result();
    if (!block) { out.reasons.push("this line can't be changed in the code"); return out; }
    // A hardware setting: NAME_PIN = board.GP2, or NAME_NUM_PIXELS = 9
    if (g.target && g.target === g.target.toUpperCase() && g.target !== block.getFieldValue("NAME")) {
      const prefix = String(block.getFieldValue("NAME")).toUpperCase() + "_";
      const spec = g.target.startsWith(prefix) && settingFields(block.type)[g.target.slice(prefix.length)];
      if (!spec) { out.reasons.push("this setting can't be changed in the code"); return out; }
      const [field, part, kind] = spec;
      const r = KINDS[kind || "pin"](f.node, g.target);
      if (r.reason) { out.reasons.push(r.reason); return out; }
      out.changes.push({ field, part, value: r.value, what: g.target, from: show(g.node), to: show(f.node) });
      return out;
    }
    if (g.key.startsWith("set_data:")) {
      const t = f.node.args[1];
      if (f.node.args.length !== 2 || !t || t.t !== "name" || t.v.split(".").length > 2) { out.reasons.push("the target needs to be a trigger, like button_a or joystick.up"); return out; }
      out.changes.push({ field: "TARGET", value: t.v.replace(".", "|"), what: "target", from: show(g.node.args[1]), to: show(t) });
      return out;
    }
    const reader = READERS[block.type] || (ToyBuilder.catalog.triggers[block.type] ? triggerReader : null);
    if (!reader) {
      const pins = Object.keys(settingFields(block.type)).length > 0;
      out.reasons.push(`this line can't be changed in the code${pins ? ". Its pins can be changed in the Hardware settings near the top" : ""}`);
      return out;
    }
    compareCall(g.node, f.node, reader(block), out);
    return out;
  }

  // ---------- Putting values into blocks ----------

  const same = (a, b) => {
    const na = numberValue(a), nb = numberValue(b);
    if (na !== null && nb !== null && String(a).trim() !== "" && String(b).trim() !== "") return na === nb;
    return String(a) === String(b);
  };

  // The value a change wants in its field (a part of a "GP8,GP9" field replaces just that part)
  function wanted(block, change, current) {
    if (change.part === undefined || change.part === null) return change.value;
    const parts = String(current).split(",");
    parts[change.part] = change.value;
    return parts.join(",");
  }

  function setField(block, field, value) {
    const f = block.getField(field);
    if (!f) return false;
    // A dropdown takes only its choices (and lists of names are made fresh)
    if (f instanceof Blockly.FieldDropdown && !f.getOptions(false).some((o) => same(o[1], value))) return false;
    block.setFieldValue(value, field);
    return same(block.getFieldValue(field), value);
  }

  // Why a field didn't take a value: the choices, or the range
  function whyNot(block, field, value, what, shown, isSet) {
    const f = block.getField(field);
    if (f instanceof Blockly.FieldDropdown) {
      const options = f.getOptions(false).filter((o) => o[1] !== ToyBuilder.NONE);
      if (isSet) {
        // Pins that only work as a set (a UART's TX and RX, an SPI bus's three pins)
        const pins = String(value).split(",").join(", ");
        return `the pins ${pins} can't be used together for ${block.getFieldValue("NAME")}. The sets the Pico has are: ${options.map((o) => o[0].replace(/\s+/g, " ")).join("; ")}`;
      }
      const choices = options.map((o) => o[1]);
      return `${shown || value} isn't one of the choices for ${what}${choices.length && choices.length <= 12 ? ` (${choices.join(", ")})` : ""}`;
    }
    if (f instanceof Blockly.FieldNumber) {
      const min = f.getMin ? f.getMin() : -Infinity, max = f.getMax ? f.getMax() : Infinity;
      const precision = f.getPrecision ? f.getPrecision() : 0;
      const n = Number(value);
      // In range, but between the steps the block uses (2.55 for a setting in steps of 0.1)
      if (n >= min && n <= max && precision && precision !== 1) return `${what} goes in steps of ${precision}, so ${shown || value} can't be used`;
      const range = Number.isFinite(min) && Number.isFinite(max) ? ` from ${min} to ${max}` : "";
      return `${what} needs to be ${precision === 1 ? "a whole number" : "a number"}${range}`;
    }
    return `the block can't hold ${value} for ${what}`;
  }

  // ---------- Reading a file's changes ----------
  //
  // ToyBuilder.readCodeEdits(ws, fileText): call right after the blocks are
  // loaded from the file's project line. Returns
  //   { edited, applied: [text], skipped: [text], olderBuilder }
  //   edited:  the code was changed since the builder wrote it
  //   applied: changes now in the blocks
  //   skipped: changes that couldn't come back (the blocks keep what they had)
  //   olderBuilder: the file was made by an older version of the builder, so
  //            some differences may come from the builder, not from editing
  ToyBuilder.readCodeEdits = function (ws, fileText) {
    const report = { edited: false, applied: [], skipped: [], olderBuilder: false };
    let project = null;
    try { project = ToyBuilder.projectFromFileText(fileText); } catch (e) { /* not a builder file */ }
    if (!project || String(fileText).trim().startsWith("{")) return report;
    const fileStmts = statements(fileText);
    const saved = project.code;
    if (saved && fingerprint(fileStmts) === saved) return report;          // not changed

    const generateStatements = () => {
      const r = ToyBuilder.generate(ws);
      return statements(r.code).map((s) => Object.assign(s, { blockId: r.lineBlocks[s.line - 1] }));
    };
    let genStmts = generateStatements();
    if (!saved && fingerprint(genStmts) === fingerprint(fileStmts)) return report;
    report.edited = true;
    report.olderBuilder = !!saved && fingerprint(genStmts) !== saved;

    const byKey = (list) => {
      const m = new Map();
      for (const s of list) if (s.key !== "import") m.set(s.key, m.has(s.key) ? null : s);    // null: written twice
      return m;
    };
    const fileByKey = byKey(fileStmts);
    let genByKey = byKey(genStmts);
    const label = (s) => `Line ${s.line}`;
    const blockOf = (s) => (s && s.blockId ? ws.getBlockById(s.blockId) : null);
    const equivalent = (g, f) => {
      if (canon(g.node) === canon(f.node)) return true;
      const block = blockOf(g);
      const r = compareStatement(g, f, block);
      return r.reasons.length === 0 && r.changes.every((c) => same(block.getFieldValue(c.field), wanted(block, c, block.getFieldValue(c.field))));
    };

    // Each statement's changes, and the field changes they add up to
    const work = [];              // [{ stmt, block, changes }]
    const matchedBefore = [];     // lines that already match the blocks
    // Imports follow from the blocks; a new or changed one can't come back
    const genImports = new Set(genStmts.filter((s) => s.key === "import").map((s) => s.text));
    for (const f of fileStmts) {
      if (f.key === "import") {
        if (!genImports.has(f.text)) report.skipped.push(`${label(f)}: ${f.shown} is a new or changed import. It doesn't come back: the builder writes the imports its blocks need.`);
        continue;
      }
      if (f.unreadable) {
        report.skipped.push(`${label(f)}: the builder can't read this line (${f.unreadable}): ${f.shown}`);
        continue;
      }
      const g = genByKey.get(f.key);
      if (fileByKey.get(f.key) === null) { report.skipped.push(`${label(f)}: ${f.target || f.key} is written more than once, so its changes can't come back.`); continue; }
      if (g === undefined) {
        report.skipped.push(`${label(f)}: ${f.shown} is a new line. New lines don't come back into the blocks: add them with blocks instead.`);
        continue;
      }
      if (g === null) continue;
      if (canon(g.node) === canon(f.node)) { matchedBefore.push(f); continue; }
      const block = blockOf(g);
      const r = compareStatement(g, f, block);
      if (r.reasons.length) {
        report.skipped.push(`${label(f)} (${f.target || "target"}): ${r.reasons.join("; ")}. The block keeps what it had.`);
        continue;
      }
      // Changes that set a field to the value it has already (like adding a
      // setting at its default) aren't changes
      const real = r.changes.filter((c) => !same(block.getFieldValue(c.field), wanted(block, c, block.getFieldValue(c.field))));
      if (real.length) work.push({ stmt: f, gen: g, block, changes: r.changes });
      else matchedBefore.push(f);
    }
    // After a line that can't be read, the rest of the file can't be checked
    const unreadable = fileStmts.some((s) => s.unreadable);
    if (unreadable) report.skipped.push("Because of that, the lines after it couldn't be checked. Fix it in the file and open it again, or make the changes in the blocks.");
    for (const [key, g] of genByKey) {
      if (g && !fileByKey.has(key) && !unreadable) {
        report.skipped.push(`${g.shown} isn't in the file any more. Taking lines out doesn't change the blocks: delete the block instead.`);
      }
    }
    if (!work.length) return report;

    // Put the values in, as one step that Undo can take back
    const keysBefore = new Set([...genByKey.keys()]);
    const fieldsOf = new Map();      // "blockId|field" -> { block, field, old, items: Set(work item) }
    for (const item of work) {
      for (const c of item.changes) {
        const id = `${item.block.id}|${c.field}`;
        if (!fieldsOf.has(id)) fieldsOf.set(id, { block: item.block, field: c.field, old: item.block.getFieldValue(c.field), items: new Set(), value: item.block.getFieldValue(c.field), what: c.what, shown: c.to, isSet: false });
        const fc = fieldsOf.get(id);
        if (c.part !== undefined && c.part !== null) fc.isSet = true;
        fc.value = wanted(item.block, c, fc.value);
        fc.items.add(item);
      }
    }
    const failed = new Map();        // work item -> reason
    Blockly.Events.setGroup(true);
    try {
      for (const fc of fieldsOf.values()) {
        if (same(fc.old, fc.value)) continue;
        if (!setField(fc.block, fc.field, fc.value)) {
          const reason = whyNot(fc.block, fc.field, fc.value, fc.what, fc.shown, fc.isSet);
          for (const item of fc.items) if (!failed.has(item)) failed.set(item, reason);
        }
      }
      const refresh = () => { for (const b of new Set(work.map((w) => w.block))) { if (b.refreshShape) b.refreshShape(); else if (b.refreshOptional) b.refreshOptional(); } };
      const undo = (items, reason) => {
        for (const fc of fieldsOf.values()) {
          if (![...fc.items].some((item) => items.has(item))) continue;
          if (!same(fc.block.getFieldValue(fc.field), fc.old)) setField(fc.block, fc.field, fc.old);
          // The other lines this field is in can't keep their changes either
          for (const item of fc.items) if (!failed.has(item)) failed.set(item, reason || `it goes with a change to ${fc.what} that couldn't come back`);
        }
        refresh();
      };
      refresh();
      undo(new Set(failed.keys()));
      // Check: make the code again. Every changed line must now match the
      // file, and every line that matched before must still match. Changed
      // lines that don't match get their values put back, until everything
      // that's left matches.
      for (let round = 0; round < 10; round++) {
        genStmts = generateStatements();
        genByKey = byKey(genStmts);
        const bad = new Set(work.filter((item) => !failed.has(item) && !(genByKey.get(item.stmt.key) && equivalent(genByKey.get(item.stmt.key), item.stmt))));
        if (bad.size) {
          bad.forEach((item) => failed.set(item, "the block couldn't make this line exactly as it's written"));
          undo(bad);
          continue;
        }
        // A line that matched before must still match. If one doesn't, a
        // change had an effect it shouldn't: put every change back.
        const brokenLine = matchedBefore.find((f) => !(genByKey.get(f.key) && equivalent(genByKey.get(f.key), f)));
        if (brokenLine) {
          undo(new Set(work), `bringing the changes back would also change line ${brokenLine.line}, so none of them came back`);
          continue;
        }
        // The blocks must make the same lines as before: no new ones, none missing
        const keysNow = new Set([...genByKey.keys()]);
        const added = [...keysNow].find((k) => !keysBefore.has(k));
        const lost = [...keysBefore].find((k) => !keysNow.has(k));
        if (added || lost) {
          undo(new Set(work), "bringing the changes back would also add or take out lines in the code, so none of them came back");
          continue;
        }
        break;
      }
    } finally {
      Blockly.Events.setGroup(false);
    }

    for (const item of work) {
      const name = item.block.getFieldValue("NAME") || item.stmt.target || "";
      if (failed.has(item)) {
        report.skipped.push(`${label(item.stmt)} (${item.stmt.target || "target"}): ${failed.get(item)}. The block keeps what it had.`);
      } else {
        for (const c of item.changes) {
          if (c.quiet) continue;
          report.applied.push(`${label(item.stmt)}: ${name && !c.what.startsWith(name.toUpperCase()) ? name + " " : ""}${c.what}: ${c.from} → ${c.to}`);
        }
      }
    }
    return report;
  };

  // For tests
  ToyBuilder._codeEdits = { tokenize, statements, canon, fingerprint };
})(typeof globalThis !== "undefined" ? globalThis : this);
