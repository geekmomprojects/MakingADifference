// Block definitions for the Toy Code Builder, and the workspace behaviour
// that keeps names unique and references up to date.
//
// Kinds of block (see catalog.js for the details of each):
//   Hardware (shared devices):  hw_mp3, hw_strip, hw_subset, hw_servo, hw_spi
//   Actions:                    act_sound, act_sequence, act_animation, act_custom_animation,
//                               act_servo, act_led
//   Action groups:              group     - holds "use" blocks; sits inside a trigger, or on its own
//   Use an action in a group:   use_sound, use_animation, use_servo, use_led (ovals that
//                               fit the group's oval slots; the group always has one empty
//                               slot at the end, added and removed as actions go in and out)
//   Use a group in a trigger:   use_group
//   Triggers:                   trigger_button, trigger_ir, trigger_toggle,
//                               trigger_switch, trigger_ping, trigger_rfid, trigger_joystick
//   How the toy runs:           toy_run, game_run
//
// The blocks look like the code they make:
//   - the first row is the Python class and the variable it's stored in,
//     like "ActionSound  song_1"
//   - the other rows are the class's parameters, written "parameter: value"
//     with the library's parameter names
//   - parameters that are rarely changed (like random_actions) are hidden
//     until the block's (+) is clicked. A hidden parameter that isn't at its
//     default value is always shown.
// Hovering over a block shows its code; right-click > "More info" explains it.

(function (root) {
  const ToyBuilder = root.ToyBuilder || (root.ToyBuilder = {});
  const Blockly = root.Blockly;
  const catalog = ToyBuilder.catalog;
  const colours = catalog.colours;
  const icons = catalog.icons;

  const NONE = "__none__";
  ToyBuilder.NONE = NONE;
  ToyBuilder.MAX_IN_A_ROW = 4;      // a group shows up to this many actions side by side
  const ACTION_TYPES = Object.keys(catalog.actions);
  const DEVICE_TYPES = Object.keys(catalog.devices);
  const TRIGGER_TYPES = Object.keys(catalog.triggers);
  const USE_TYPES = Object.values(catalog.families).map((f) => f.useBlock);
  const NAMED_TYPES = [...DEVICE_TYPES, ...ACTION_TYPES, "group", ...TRIGGER_TYPES];
  // Blocks that only work inside another block (greyed out if left on their own)
  const INSIDE_ONLY_TYPES = [...USE_TYPES, "use_group"];
  Object.assign(ToyBuilder, { ACTION_TYPES, DEVICE_TYPES, TRIGGER_TYPES, USE_TYPES, NAMED_TYPES });

  // Which fields hold pins, and which kind of pin each one is (for choosing a free pin)
  ToyBuilder.PIN_FIELDS = {
    hw_strip:         { PIN: "strip" },
    hw_servo:         { PIN: "servo" },
    act_led:          { PIN: "led" },
    trigger_button:   { PIN: "button" },
    trigger_ir:       { PIN: "button" },
    trigger_toggle:   { PIN: "button" },
    trigger_switch:   { PIN: "button" },
    trigger_ping:     { TRIG: "trig", ECHO: "echo" },
    trigger_rfid:     { RST_PIN: "rst", CS_PIN: "cs" },
    trigger_joystick: { UP_PIN: "stick", DOWN_PIN: "stick", LEFT_PIN: "stick", RIGHT_PIN: "stick" },
  };

  // ---------- The workspace and board being used ----------
  ToyBuilder.mainWorkspace = null;
  ToyBuilder.setMainWorkspace = (ws) => { ToyBuilder.mainWorkspace = ws; };
  ToyBuilder.board = "pico";
  ToyBuilder.getBoard = () => catalog.boards[ToyBuilder.board] || catalog.boards.pico;

  // Blocks of these types in the main workspace
  function blocksOf(types) {
    const ws = ToyBuilder.mainWorkspace;
    if (!ws) return [];
    return [].concat(...[].concat(types).map((t) => ws.getBlocksByType(t, true)));
  }
  ToyBuilder.blocksOf = blocksOf;

  // The actions in a group's slots, in order (enabled ones only, unless all is true)
  ToyBuilder.actionsIn = function (group, all) {
    const result = [];
    for (let i = 0; i < (group.actionSlots || 0); i++) {
      const b = group.getInputTargetBlock("ACTION" + i);
      if (b && !b.isInsertionMarker() && (all || b.isEnabled())) result.push(b);
    }
    return result;
  };

  // Statement blocks chained one after another inside an input
  function chainOf(block, inputName) {
    const result = [];
    let child = block.getInputTargetBlock(inputName);
    while (child) { result.push(child); child = child.getNextBlock(); }
    return result;
  }
  ToyBuilder.chainOf = chainOf;

  // ---------- Field helpers ----------
  const pinOptions = () => ToyBuilder.getBoard().pins.map((p) => [p, p]);
  const ledPinOptions = () => (ToyBuilder.getBoard().builtinLed ? [["LED", "LED"]] : []).concat(pinOptions());
  const pinField = () => new Blockly.FieldDropdown(pinOptions);
  const boolField = () => new Blockly.FieldDropdown([["True", "True"], ["False", "False"]]);

  // Names are Python variable names: lower case letters, digits and "_",
  // not starting with a digit. Spaces and "-" become "_" as you type.
  function nameValidator(text) {
    const name = String(text).toLowerCase().replace(/[\s-]+/g, "_").replace(/[^a-z0-9_]/g, "");
    if (!name || /^[0-9]/.test(name)) return null;      // not allowed: keep the old name
    return name;
  }
  ToyBuilder.nameValidator = nameValidator;
  const nameField = (defaultName) => new Blockly.FieldTextInput(defaultName, nameValidator);
  const classLabel = (cls) => new Blockly.FieldLabel(cls, "tbClass");    // the Python class, shown on the block

  // A labelled parameter: "track_num:" followed by its field
  const param = (input, label, field, name) => input.appendField(new Blockly.FieldLabel(label + ":"), name + "_LABEL").appendField(field, name);

  // The first row of a block: [icon] Class  variable_name  (+)
  // endRow: make it a row that always ends after its fields (for blocks that
  // show some inputs side by side)
  function header(block, cls, defaultName, icon, iconLabel, endRow) {
    const input = endRow ? block.appendEndRowInput("HEADER") : block.appendDummyInput("HEADER");
    if (icon) input.appendField(new Blockly.FieldImage(icon, 18, 18, iconLabel));
    input.appendField(classLabel(cls));
    if (defaultName !== null) input.appendField(nameField(defaultName), "NAME");
    return input;
  }

  // ---------- The handle that "use" blocks are dragged out of ----------
  // A small oval next to an action's (or group's) name. Dragging it makes a
  // new "use" block for that action and drags it; clicking it puts the new
  // block just to the right of the action.
  class FieldUseHandle extends Blockly.FieldImage {
    constructor(useType, valueField, alt) {
      super(icons.handle, 42, 24, alt);
      this.useType = useType;          // the block it makes: use_sound, use_group, ...
      this.valueField = valueField;    // the field on that block that names this block
    }
    onMouseDown_(e) {
      const source = this.getSourceBlock();
      const ws = source && source.workspace;
      if (!source || source.isInFlyout || !ws || !ws.rendered || ws !== ToyBuilder.mainWorkspace || source.isDeadOrDying()) {
        return super.onMouseDown_(e);
      }
      const gesture = ws.getGesture(e);
      if (!gesture) return;
      Blockly.Events.setGroup(true);
      const eventGroup = Blockly.Events.getGroup();
      const made = ws.newBlock(this.useType);
      made.initSvg();
      setListedValue(made, this.valueField, source.getFieldValue("NAME"));
      made.render();
      const at = Blockly.utils.svgMath.screenToWsCoordinates(ws, new Blockly.utils.Coordinate(e.clientX, e.clientY));
      made.moveTo(new Blockly.utils.Coordinate(at.x - 20, at.y - 14));
      const start = made.getRelativeToSurfaceXY();
      gesture.handleBlockStart(e, made);     // drag the new block, not the action
      // After the button is released: if the new block wasn't dragged, move it
      // next to the action so it doesn't cover the action's name
      const done = () => {
        document.removeEventListener("pointerup", done, true);
        setTimeout(() => {
          if (!made.isDeadOrDying() && !made.getParent()) {
            const now = made.getRelativeToSurfaceXY();
            if (now.x === start.x && now.y === start.y) {
              const s = source.getRelativeToSurfaceXY();
              made.moveTo(new Blockly.utils.Coordinate(s.x + source.getHeightWidth().width + 16, s.y));
            }
          }
          if (Blockly.Events.getGroup() === eventGroup) Blockly.Events.setGroup(false);
        }, 0);
      };
      document.addEventListener("pointerup", done, true);
    }
  }
  const useHandle = (useType, valueField, alt) => new FieldUseHandle(useType, valueField, alt);

  // Hover: the code the block becomes. Right-click > More info: what it's for.
  function describe(block, text) {
    block.infoText = text;
    block.setTooltip(() => (ToyBuilder.codeHint ? ToyBuilder.codeHint(block) : ""));
  }
  ToyBuilder.showInfo = ToyBuilder.showInfo || function () {};      // app.js shows a window

  // ---------- Optional parameters, shown with (+) ----------
  //   specs: [{ name, label, field, def, applies }]: the field name, the
  //   parameter name shown, the field, the default value (the library's
  //   default), and (optionally) a test for whether the parameter applies
  //   at the moment (an animation's settings depend on its pattern)
  function addOptional(block, specs) {
    block.optionalSpecs = specs;
    const toggle = new Blockly.FieldImage(icons.plus, 16, 16, "Show more parameters", (f) => f.getSourceBlock().toggleOptional());
    block.getInput("HEADER").appendField(toggle, "TOGGLE");
    const input = block.appendDummyInput("OPTIONAL");
    for (const s of specs) param(input, s.label, s.field, s.name);
    for (const s of specs) block.setFieldValue(s.def, s.name);
    block.refreshOptional();
  }

  const OPTIONAL_MIXIN = {
    optionsOpen: false,
    toggleOptional() {
      const before = JSON.stringify(this.saveExtraState());
      this.optionsOpen = !this.optionsOpen;
      this.refreshOptional();
      const after = JSON.stringify(this.saveExtraState());
      if (Blockly.Events.isEnabled()) Blockly.Events.fire(new Blockly.Events.BlockChange(this, "mutation", null, before, after));
    },
    // Show a parameter if (+) was clicked, or if it isn't at its default value
    refreshOptional() {
      if (!this.optionalSpecs) return;
      let hidden = 0, shown = 0, changed = false;
      const visibleSpecs = this.optionalSpecs.map((s) => {
        const applies = !s.applies || s.applies(this);
        const visible = applies && (this.optionsOpen || String(this.getFieldValue(s.name)) !== String(s.def));
        if (applies) visible ? shown++ : hidden++;
        return visible;
      });
      // The row first: showing a row shows all its fields
      const input = this.getInput("OPTIONAL");
      if (input.isVisible() !== shown > 0) { input.setVisible(shown > 0); changed = true; }
      this.optionalSpecs.forEach((s, i) => {
        for (const f of [this.getField(s.name + "_LABEL"), this.getField(s.name)]) {
          if (f.isVisible() !== visibleSpecs[i]) { f.setVisible(visibleSpecs[i]); changed = true; }
        }
      });
      const toggle = this.getField("TOGGLE");
      const icon = this.optionsOpen ? icons.minus : icons.plus;
      const toggleVisible = (this.optionsOpen && shown + hidden > 0) || hidden > 0;
      if (toggle.getValue() !== icon) { toggle.setValue(icon); toggle.setAlt && toggle.setAlt(this.optionsOpen ? "Hide parameters left at their defaults" : "Show more parameters"); changed = true; }
      if (toggle.isVisible() !== toggleVisible) { toggle.setVisible(toggleVisible); changed = true; }
      if (changed && this.rendered && this.queueRender) this.queueRender();
    },
  };

  // Every block type here gets these: saving whether (+) is open, keeping
  // its shown parts up to date, and the "More info" menu item.
  function defineBlock(type, def) {
    Blockly.Blocks[type] = Object.assign({}, OPTIONAL_MIXIN, {
      saveExtraState() {
        const state = {};
        if (this.optionsOpen) state.open = true;
        if (this.trackCount !== undefined) state.tracks = this.trackCount;
        if (this.actionSlots !== undefined) state.actions = this.actionSlots;
        if (this.tagCount) state.tags = this.tagRows();
        if (this.streakCount) state.streaks = this.streakRows();
        return Object.keys(state).length ? state : null;
      },
      loadExtraState(state) {
        state = state || {};
        if (this.tagCount !== undefined) this.setTags(state.tags || []);
        if (this.streakCount !== undefined) this.setStreaks(state.streaks || []);
        if (this.trackCount !== undefined && state.tracks) this.setTrackCount(state.tracks);
        if (this.actionSlots !== undefined && state.actions) this.setActionSlots(state.actions);
        this.optionsOpen = !!state.open;
        this.refreshOptional();
      },
      onchange(e) {
        if (this.updateSlots) this.updateSlots(e);
        this.refreshOptional();
        if (this.refreshShape) this.refreshShape();
      },
      customContextMenu(options) {
        // A block that can't be deleted (the run block) can't be copied either
        if (!this.isOwnDeletable()) {
          for (let i = options.length - 1; i >= 0; i--) if (/^Duplicate/.test(options[i].text)) options.splice(i, 1);
        }
        if (!this.infoText || this.isInFlyout) return;
        const block = this;
        options.unshift({
          text: "More info",
          enabled: true,
          callback() { ToyBuilder.showInfo(block.getField("NAME") ? `${block.infoTitle} ${block.getFieldValue("NAME")}` : block.infoTitle, block.infoText); },
        });
      },
    }, def);
  }

  // ---------- Dropdown menus that list things in the workspace ----------
  // Menu options from a list of names: alphabetical, each name once
  const nameOptions = (names) => [...new Set(names)].sort((a, b) => a.localeCompare(b)).map((n) => [n, n]);

  // deviceTypes: the kinds of device the menu lists (an animation can use a
  // whole strip or a section of one)
  function deviceMenu(deviceTypes) {
    const names = blocksOf(deviceTypes).map((b) => b.getFieldValue("NAME"));
    if (names.length === 0) return [[`(no ${catalog.devices[deviceTypes[0]].label} yet)`, NONE]];
    return nameOptions(names);
  }

  ToyBuilder.getActions = function () {
    return blocksOf(ACTION_TYPES).map((b) => ({ name: b.getFieldValue("NAME"), type: b.type, family: catalog.actions[b.type].family }));
  };
  function actionMenu(family) {
    const names = ToyBuilder.getActions().filter((a) => a.family === family).map((a) => a.name);
    if (names.length === 0) return [[catalog.families[family].none, NONE]];
    return nameOptions(names);
  }
  function groupMenu() {
    const names = blocksOf("group").map((b) => b.getFieldValue("NAME"));
    if (names.length === 0) return [["(no groups yet)", NONE]];
    return nameOptions(names);
  }

  // A trigger's lists of action groups: [input, target suffix, keyword]. Most
  // triggers have a fixed set (see catalog.js); an RFID reader also has one
  // for each named tag (keyword null: they're written as tag_action_groups).
  ToyBuilder.slotsOf = (b) => (b.type === "trigger_rfid"
    ? [...b.tagRows().map(([name], i) => ["TAG" + i, name, null]), ...catalog.triggers[b.type].slots]
    : catalog.triggers[b.type].slots);

  // Things an instruction can ask for: each trigger, or one direction of a
  // switch or joystick. Value "joystick|up", shown as in the code: "joystick.up".
  ToyBuilder.getTargets = function () {
    const targets = [];
    for (const b of blocksOf(TRIGGER_TYPES)) {
      const name = b.getFieldValue("NAME");
      for (const [, suffix] of ToyBuilder.slotsOf(b)) {
        targets.push({ value: suffix ? `${name}|${suffix}` : name, text: suffix ? `${name}.${suffix}` : name, block: b, suffix });
      }
    }
    return targets;
  };
  const targetMenu = () => [["(choose a trigger)", NONE],
    ...ToyBuilder.getTargets().sort((a, b) => a.text.localeCompare(b.text)).map((t) => [t.text, t.value])];

  // Triggers that can give the instructions (ones with a single list of groups)
  function instructionMenu() {
    const names = blocksOf(TRIGGER_TYPES).filter((b) => catalog.triggers[b.type].slots.length === 1).map((b) => b.getFieldValue("NAME"));
    if (names.length === 0) return [["(no triggers yet)", NONE]];
    return nameOptions(names);
  }

  // The name of the trigger that gives the instructions, if the toy is a game
  ToyBuilder.instructionTriggerName = function () {
    const game = blocksOf("game_run").find((b) => b.isEnabled());
    const name = game ? game.getFieldValue("INSTRUCTIONS") : null;
    return name && name !== NONE ? name : null;
  };

  // ---------- Hardware ----------
  defineBlock("hw_mp3", {
    init() {
      header(this, "DYPlayer", catalog.devices.hw_mp3.defaultName);
      this.appendDummyInput()
        .appendField("uart (tx, rx):")
        .appendField(new Blockly.FieldDropdown(() => ToyBuilder.getBoard().uartPairs.map(([tx, rx, n]) => [`${tx}, ${rx}  (UART${n})`, `${tx},${rx}`])), "UART");
      this.setColour(colours.hardware);
      this.infoTitle = "MP3 player";
      describe(this, "An MP3 player (DY-SV5W or DY-SV17F) that plays sounds. Connect the Pico's TX pin to the player's RX pin, and the Pico's RX pin to the player's TX pin.\n\nA toy can have two MP3 players, on pins from different UARTs (the Pico has two: UART0 and UART1). Each sound picks its player.");
    },
  });

  defineBlock("hw_strip", {
    init() {
      header(this, "neopixel.NeoPixel", catalog.devices.hw_strip.defaultName);
      const row = this.appendDummyInput();
      param(row, "pin", pinField(), "PIN");
      param(row, "n", new Blockly.FieldNumber(9, 1, 1000, 1), "COUNT");
      param(row, "brightness", new Blockly.FieldNumber(0.2, 0.01, 1, 0.01), "BRIGHTNESS");
      this.setFieldValue("GP27", "PIN");
      this.setColour(colours.hardware);
      this.infoTitle = "LED strip";
      describe(this, "A strip of NeoPixel (WS2812) LEDs.\n\npin: the pin connected to the strip's data-in wire.\nn: the number of LEDs on the strip.\nbrightness: from 0.01 (dim) to 1 (full brightness).\n\nA toy can have several strips. Each animation picks its strip.");
    },
  });

  defineBlock("hw_subset", {
    init() {
      header(this, "PixelSubset", catalog.devices.hw_subset.defaultName);
      const row = this.appendDummyInput();
      param(row, "pixel_object", new Blockly.FieldDropdown(() => deviceMenu(["hw_strip"])), "DEVICE");
      param(row, "start", new Blockly.FieldNumber(0, 0, 999, 1), "START");
      param(row, "end", new Blockly.FieldNumber(5, 1, 1000, 1), "END");
      this.setColour(colours.hardware);
      this.infoTitle = "LED strip section";
      describe(this, "Part of an LED strip, used like a strip of its own: an animation can run on just these LEDs. Two sections of one strip can play different animations at the same time.\n\npixel_object: the LED strip it's part of.\nstart: the first LED in the section. The LED at the strip's data-in end is LED 0.\nend: the LED after the last one. For example, start 0 and end 5 is LEDs 0, 1, 2, 3 and 4.");
    },
  });

  defineBlock("hw_servo", {
    init() {
      header(this, "servo.Servo", catalog.devices.hw_servo.defaultName);
      param(this.appendDummyInput(), "pin", pinField(), "PIN");
      this.setFieldValue("GP12", "PIN");
      this.setColour(colours.hardware);
      this.infoTitle = "Servo";
      describe(this, "A servo motor. The pin is the servo's signal wire. Power the servo from 5V (VBUS), not 3.3V.\n\nA toy can have several servos. Each servo motion picks its servo.");
    },
  });

  defineBlock("hw_spi", {
    init() {
      header(this, "busio.SPI", catalog.devices.hw_spi.defaultName);
      this.appendDummyInput()
        .appendField("clock, MOSI, MISO:")
        .appendField(new Blockly.FieldDropdown(() => ToyBuilder.getBoard().spiPins.map(([c, mo, mi, n]) => [`${c}, ${mo}, ${mi}  (SPI${n})`, `${c},${mo},${mi}`])), "PINS");
      this.setColour(colours.hardware);
      this.infoTitle = "SPI bus";
      describe(this, "The SPI bus that RFID readers are connected to. Connect the Pico's clock pin to each reader's SCK, MOSI to MOSI, and MISO to MISO.\n\nSeveral readers can share one SPI bus: each reader also has its own cs_pin, and they can share one rst_pin, chosen on each RfidTrigger block.\n\nThe Pico has two SPI buses (SPI0 and SPI1); each pin set in the list belongs to one of them.");
    },
  });

  // ---------- Actions ----------
  const familyColour = (type) => catalog.families[catalog.actions[type].family].colour;
  // [icon] Class  name  [handle]: the handle is dragged to make a "use" oval
  function actionHeader(block, type) {
    const info = catalog.actions[type];
    const family = catalog.families[info.family];
    return header(block, info.cls, info.defaultName, info.icon, family.label)
      .appendField(useHandle(family.useBlock, "ACTION", `Drag this into an action group to use this ${family.label}`), "HANDLE");
  }
  const deviceField = (type) => new Blockly.FieldDropdown(() => deviceMenu(catalog.actions[type].devices));

  defineBlock("act_sound", {
    init() {
      actionHeader(this, "act_sound");
      const row = this.appendDummyInput();
      param(row, "player", deviceField("act_sound"), "DEVICE");
      param(row, "track_num", new Blockly.FieldNumber(1, 1, 9999, 1), "TRACK");
      addOptional(this, [{ name: "DURATION", label: "track_duration", field: new Blockly.FieldNumber(0, 0, 600, 0.1), def: 0 }]);
      this.setColour(familyColour("act_sound"));
      this.infoTitle = "Sound";
      describe(this, "Plays one track on an MP3 player.\n\nplayer: which MP3 player plays it.\ntrack_num: the track's number. Track numbers follow the order the files were saved to the SD card.\ntrack_duration (optional): stop the track after this many seconds. 0 means play until its action group ends (and leaves it out of the code).");
    },
  });

  defineBlock("act_sequence", {
    init() {
      actionHeader(this, "act_sequence");
      param(this.appendDummyInput(), "player", deviceField("act_sequence"), "DEVICE");
      this.appendDummyInput("ADD")
        .appendField(new Blockly.FieldImage(icons.plus, 16, 16, "Add a track", (f) => f.getSourceBlock().changeTracks(null)))
        .appendField("add a track");
      this.trackCount = 0;
      this.setTrackCount(2, [[1, 3], [2, 3]]);
      this.setColour(familyColour("act_sequence"));
      this.infoTitle = "Sound sequence";
      describe(this, "Plays two or more tracks one after another. Each row is one track: its track number, and how many seconds to play it for.\n\nIn the code, the track numbers make track_list and the seconds make duration_list.\n\nMake the action group long enough for all the tracks.");
    },
    // The [track, seconds] in each row
    rowValues() {
      const rows = [];
      for (let i = 0; i < this.trackCount; i++) rows.push([this.getFieldValue("TRACK" + i), this.getFieldValue("SECONDS" + i)]);
      return rows;
    },
    // Rebuild the rows (keeping their values, or using `values`)
    setTrackCount(count, values) {
      const rows = values || this.rowValues();
      while (rows.length < count) {
        const last = rows[rows.length - 1] || [0, 3];
        rows.push([Number(last[0]) + 1, last[1]]);
      }
      for (let i = 0; i < this.trackCount; i++) this.removeInput("ROW" + i);
      this.trackCount = count;
      for (let i = 0; i < count; i++) {
        const row = this.appendDummyInput("ROW" + i);
        param(row, "track", new Blockly.FieldNumber(rows[i][0], 1, 9999, 1), "TRACK" + i);
        param(row, "seconds", new Blockly.FieldNumber(rows[i][1], 0.1, 600, 0.1), "SECONDS" + i);
        if (count > 2) {
          const index = i;
          row.appendField(new Blockly.FieldImage(icons.minus, 16, 16, "Remove this track", (f) => f.getSourceBlock().changeTracks(index)));
        }
        this.moveInputBefore("ROW" + i, "ADD");
      }
    },
    // Add a track (removeIndex null), or remove the track in that row
    changeTracks(removeIndex) {
      const before = JSON.stringify(this.saveExtraState());
      const rows = this.rowValues();
      if (removeIndex === null) this.setTrackCount(this.trackCount + 1, rows);
      else { rows.splice(removeIndex, 1); this.setTrackCount(this.trackCount - 1, rows); }
      const after = JSON.stringify(this.saveExtraState());
      if (Blockly.Events.isEnabled()) Blockly.Events.fire(new Blockly.Events.BlockChange(this, "mutation", null, before, after));
      if (this.rendered && this.queueRender) this.queueRender();
    },
  });

  // The fields for a (red, green, blue) colour, shown as  color: (255, 0, 0)
  const COLOUR_FIELDS = ["COLOUR_LABEL", "COLOUR_R", "COLOUR_SEP1", "COLOUR_G", "COLOUR_SEP2", "COLOUR_B", "COLOUR_END"];
  function addColour(input, [r, g, b]) {
    const part = () => new Blockly.FieldNumber(0, 0, 255, 1);
    input.appendField(new Blockly.FieldLabel("color: ("), "COLOUR_LABEL")
      .appendField(part(), "COLOUR_R").appendField(new Blockly.FieldLabel(","), "COLOUR_SEP1")
      .appendField(part(), "COLOUR_G").appendField(new Blockly.FieldLabel(","), "COLOUR_SEP2")
      .appendField(part(), "COLOUR_B").appendField(new Blockly.FieldLabel(")"), "COLOUR_END");
    input.sourceBlock.setFieldValue(r, "COLOUR_R");
    input.sourceBlock.setFieldValue(g, "COLOUR_G");
    input.sourceBlock.setFieldValue(b, "COLOUR_B");
  }

  // Each pattern's optional settings, as (+) parameters that only apply to that pattern
  const animationOptionField = (o) => {
    if (o.type === "bool") return boolField();
    if (o.type === "number") return new Blockly.FieldNumber(o.def, 0.1, 600, 0.1);
    return new Blockly.FieldNumber(o.def, 0, 1000, 1);
  };
  ToyBuilder.animationOptionField = (pattern, o) => `OPT_${pattern}_${o.name}`;
  const animationOptionSpecs = () => [].concat(...Object.entries(catalog.animations).map(([pattern, info]) =>
    info.options.map((o) => ({
      name: ToyBuilder.animationOptionField(pattern, o), label: o.name, field: animationOptionField(o),
      def: o.type === "bool" ? (o.def ? "True" : "False") : o.def,
      applies: (block) => block.getFieldValue("PATTERN") === pattern,
    }))));

  defineBlock("act_animation", {
    init() {
      actionHeader(this, "act_animation");
      const row = this.appendDummyInput();
      param(row, "animation", new Blockly.FieldDropdown(Object.keys(catalog.animations).map((a) => [a, a])), "PATTERN");
      param(row, "pixel_object", deviceField("act_animation"), "DEVICE");
      const settings = this.appendDummyInput("SETTINGS");
      param(settings, "speed", new Blockly.FieldNumber(0.1, 0.01, 10, 0.01), "SPEED");
      addColour(settings, [0, 0, 255]);
      addOptional(this, animationOptionSpecs());
      this.setFieldValue("Chase", "PATTERN");
      this.setColour(familyColour("act_animation"));
      this.infoTitle = "LED animation";
      describe(this, "Runs an animation from the Adafruit LED Animation library on an LED strip, or on a section of one.\n\nanimation: the pattern.\npixel_object: the LED strip (or section) it runs on.\nspeed: seconds per step. A smaller number is faster. (Solid has no speed.)\ncolor: (red, green, blue), each from 0 to 255. For example (255, 0, 0) is red and (255, 255, 255) is white. (Rainbow patterns and ColorCycle use every colour, so they have none.)\n\nClick (+) for the pattern's other settings, like size and spacing for Chase, or tail_length and bounce for Comet.\n\nFor a pattern that isn't in the list, use a custom animation.");
      this.refreshShape();
    },
    // Only show the settings the chosen pattern uses
    refreshShape() {
      const info = catalog.animations[this.getFieldValue("PATTERN")] || {};
      let changed = false;
      // The row first: showing a row shows all its fields
      const settings = this.getInput("SETTINGS");
      if (settings.isVisible() !== !!(info.speed || info.colour)) { settings.setVisible(!!(info.speed || info.colour)); changed = true; }
      for (const [names, used] of [[["SPEED_LABEL", "SPEED"], info.speed], [COLOUR_FIELDS, info.colour]]) {
        for (const f of names.map((n) => this.getField(n))) {
          if (f.isVisible() !== !!used) { f.setVisible(!!used); changed = true; }
        }
      }
      if (changed && this.rendered && this.queueRender) this.queueRender();
      this.refreshOptional();               // the (+) settings depend on the pattern too
    },
  });

  // A custom animation: any animation class, with its arguments typed in.
  //   ActionAnimation  name
  //   animation: RainbowComet( eyes , speed=0.1, tail_length=7 )
  //   import from: adafruit_led_animation.animation.rainbowcomet
  // The module follows the class name (adafruit_led_animation.animation.<lower
  // case>) until the module is changed by hand.
  const identifierValidator = (text) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(String(text).trim()) ? String(text).trim() : null);
  const moduleValidator = (text) => (/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(String(text).trim()) ? String(text).trim() : null);
  defineBlock("act_custom_animation", {
    init() {
      actionHeader(this, "act_custom_animation");
      const classField = new Blockly.FieldTextInput("RainbowComet", function (text) {
        const cls = identifierValidator(text);
        const block = this.getSourceBlock();
        if (cls && block && block.getFieldValue("MODULE") === catalog.animationModule(this.getValue())) {
          block.setFieldValue(catalog.animationModule(cls), "MODULE");
        }
        return cls;
      });
      this.appendDummyInput()
        .appendField("animation:").appendField(classField, "CLASS").appendField("(")
        .appendField(new Blockly.FieldDropdown(() => deviceMenu(catalog.actions.act_custom_animation.devices)), "DEVICE")
        .appendField(",")
        .appendField(new Blockly.FieldTextInput("speed=0.1, tail_length=7, bounce=True", (t) => String(t).replace(/[\r\n]+/g, " ")), "ARGS")
        .appendField(")");
      this.appendDummyInput()
        .appendField("import from:")
        .appendField(new Blockly.FieldTextInput(catalog.animationModule("RainbowComet"), moduleValidator), "MODULE");
      this.setColour(familyColour("act_custom_animation"));
      this.infoTitle = "Custom LED animation";
      describe(this, "Any animation class, with its settings typed in, for patterns that aren't in the LED animation block's list.\n\nanimation: the class name, then the LED strip (or section) it runs on, then the rest of its arguments as they'd be written in Python, like speed=0.1, tail_length=7, bounce=True. The builder can't check these, so mistakes show up as errors on the Pico.\n\nimport from: the module the class comes from. For the Adafruit LED Animation library's patterns this is filled in as you type the class name: adafruit_led_animation.animation. followed by the name in lower case (for MulticolorComet, it's multicolor_comet).\n\nThe Adafruit library's patterns are listed at docs.circuitpython.org/projects/led-animation.");
    },
  });

  defineBlock("act_servo", {
    init() {
      actionHeader(this, "act_servo");
      const row = this.appendDummyInput();
      param(row, "servo_obj", deviceField("act_servo"), "DEVICE");
      param(row, "start_angle", new Blockly.FieldNumber(20, 0, 180, 1), "START");
      param(row, "end_angle", new Blockly.FieldNumber(160, 0, 180, 1), "END");
      param(row, "period", new Blockly.FieldNumber(3, 0.2, 60, 0.1), "PERIOD");
      this.setColour(familyColour("act_servo"));
      this.infoTitle = "Servo motion";
      describe(this, "Swings a servo back and forth between two angles.\n\nservo_obj: the servo that moves.\nstart_angle, end_angle: the two angles, from 0 to 180 degrees.\nperiod: the seconds for one full swing. A smaller number is faster.");
    },
  });

  defineBlock("act_led", {
    init() {
      actionHeader(this, "act_led");
      param(this.appendDummyInput(), "pin", new Blockly.FieldDropdown(ledPinOptions), "PIN");
      this.setColour(familyColour("act_led"));
      this.infoTitle = "LED";
      describe(this, "Turns a single LED on while its action group plays.\n\npin: the pin the LED is connected to (with a resistor, between the pin and GND). LED is the Pico's built-in LED.");
    },
  });

  // ---------- Action groups, and using actions and groups ----------

  // Is this group one of the instructions in a game? (It's inside the
  // instructions trigger, or used there by name.)
  ToyBuilder.isInstructionGroup = function (group) {
    const instructions = ToyBuilder.instructionTriggerName();
    if (!instructions) return false;
    const trigger = blocksOf(TRIGGER_TYPES).find((b) => b.getFieldValue("NAME") === instructions && catalog.triggers[b.type].slots.length === 1);
    if (!trigger) return false;
    const name = group.getFieldValue("NAME");
    return chainOf(trigger, "GROUPS").some((b) => b === group || (b.type === "use_group" && b.getFieldValue("GROUP") === name));
  };

  defineBlock("group", {
    init() {
      // Rows end after their fields (EndRowInput), so that the action slots
      // can sit side by side between them when the block shows them in a row
      header(this, "ActionGroup", "group_1", null, null, true)
        .appendField(useHandle("use_group", "GROUP", "Drag this into a trigger to use this group there too"), "HANDLE");
      param(this.appendEndRowInput(), "duration", new Blockly.FieldNumber(5, 0.1, 3600, 0.1), "SECONDS");
      this.appendDummyInput("ACTIONS_LABEL").appendField("actions:");
      this.appendEndRowInput("SLOTS_END");
      param(this.appendEndRowInput("TARGET_ROW"), "target", new Blockly.FieldDropdown(targetMenu), "TARGET");
      this.actionSlots = 0;
      this.setActionSlots(1);
      this.setPreviousStatement(true, "Group");
      this.setNextStatement(true, "Group");
      this.setColour(colours.group);
      this.infoTitle = "Action group";
      describe(this, "An action group: the actions inside start together, play for duration seconds, then stop together.\n\nPut a group inside a trigger, or leave it on its own and use it in one or more triggers with \"use group\" blocks.\n\ntarget (instruction games only): groups that are instructions say which trigger the user should activate next. In the code, this is group.set_data(\"target\", trigger).");
      this.refreshShape();
    },
    // The oval slots for actions: ACTION0, ACTION1, ... after "actions:".
    // Slots are only added or removed at the end, and only when empty.
    // Up to MAX_IN_A_ROW actions sit side by side; more go one per row.
    setActionSlots(count) {
      count = Math.max(1, count);
      while (this.actionSlots < count) {
        const name = "ACTION" + this.actionSlots;
        this.appendValueInput(name).setCheck("ActionUse");
        this.moveInputBefore(name, "SLOTS_END");
        this.actionSlots++;
      }
      while (this.actionSlots > count) {
        this.actionSlots--;
        const input = this.getInput("ACTION" + this.actionSlots);
        const child = input.connection.targetBlock();
        if (child) child.unplug();
        this.removeInput("ACTION" + this.actionSlots);
      }
      const inRow = this.actionSlots - 1 <= ToyBuilder.MAX_IN_A_ROW;     // (one slot is the empty one)
      if (this.inputsInline !== inRow) this.setInputsInline(inRow);
      // The row-ender after the slots is only needed when they're in a row
      const end = this.getInput("SLOTS_END");
      if (end.isVisible() !== inRow) end.setVisible(inRow);
    },
    // After an action is dropped in or taken out: move the actions up to fill
    // any gap, and leave exactly one empty slot at the end. (Not while
    // dragging, and not while undoing, which puts things back by itself.)
    updateSlots(e) {
      if (!e || !e.recordUndo || this.isInFlyout || this.isDeadOrDying()) return;
      if (![Blockly.Events.BLOCK_MOVE, Blockly.Events.BLOCK_DELETE, Blockly.Events.BLOCK_CREATE].includes(e.type)) return;
      if (this.workspace.isDragging && this.workspace.isDragging()) return;
      const actions = ToyBuilder.actionsIn(this, true);
      const wanted = actions.length + 1;
      const inPlace = actions.every((b, i) => this.getInputTargetBlock("ACTION" + i) === b);
      if (inPlace && this.actionSlots === wanted) return;
      const oldGroup = Blockly.Events.getGroup();
      Blockly.Events.setGroup(e.group || true);
      try {
        actions.forEach((b, i) => {
          const conn = this.getInput("ACTION" + i).connection;
          if (conn.targetBlock() !== b) { b.unplug(); conn.connect(b.outputConnection); }
        });
        if (this.actionSlots !== wanted) {
          const before = JSON.stringify(this.saveExtraState());
          this.setActionSlots(wanted);
          Blockly.Events.fire(new Blockly.Events.BlockChange(this, "mutation", null, before, JSON.stringify(this.saveExtraState())));
        }
      } finally {
        Blockly.Events.setGroup(oldGroup);
      }
    },
    // The target row only appears on groups that are instructions in a game
    refreshShape() {
      const show = ToyBuilder.isInstructionGroup(this);
      const row = this.getInput("TARGET_ROW");
      if (row.isVisible() !== show) {
        row.setVisible(show);
        if (this.rendered && this.queueRender) this.queueRender();
      }
    },
  });

  for (const [familyKey, family] of Object.entries(catalog.families)) {
    defineBlock(family.useBlock, {
      init() {
        this.appendDummyInput()
          .appendField(new Blockly.FieldImage(family.icon, 18, 18, family.label))
          .appendField(new Blockly.FieldDropdown(() => actionMenu(familyKey)), "ACTION");
        this.setOutput(true, "ActionUse");
        this.setOutputShape(2);       // an oval (the zelos renderer's ROUND shape)
        this.setColour(family.colour);
        this.infoTitle = `Use a ${family.label}`;
        describe(this, `Plays one of the ${family.label}s you've made, as part of this action group. It doesn't make a new action: it uses one by its name, and you can pick a different one from the list. To get one, drag the small oval handle next to an action's name. In the code, it's the action's name in the ActionGroup(...) list.`);
      },
    });
  }

  defineBlock("use_group", {
    init() {
      this.appendDummyInput()
        .appendField("use group")
        .appendField(new Blockly.FieldDropdown(groupMenu), "GROUP");
      this.setPreviousStatement(true, "Group");
      this.setNextStatement(true, "Group");
      this.setColour(colours.group);
      this.infoTitle = "Use a group";
      describe(this, "Uses an action group you've already made, so several triggers can play the same group. To get one, drag the small oval handle next to a group's name. In the code, it's the group's name in the trigger's list of action groups.");
    },
  });

  // ---------- Triggers ----------
  // Optional parameters shared by triggers
  const randomSpec = () => ({ name: "RANDOM", label: "random_actions", field: boolField(), def: "False" });
  const restartSpec = (def) => ({ name: "ALLOW_RESTART", label: "allow_restart", field: boolField(), def });
  const OPTIONAL_HELP = "\n\nClick (+) for more parameters:\nrandom_actions: True plays a random group each time. False plays the groups in order.\nallow_restart: what happens if it's activated while its actions are playing. True starts the next group; False just stops.";

  // The (+) by a list of action groups: add a new group at the end of it.
  // Trigger blocks and the game block have this.
  const ADD_GROUP_METHODS = {
    addGroupTo(inputName) {
      if (this.isInFlyout) return null;
      const ws = this.workspace;
      const oldHeight = this.rendered ? this.getHeightWidth().height : 0;
      Blockly.Events.setGroup(true);
      try {
        const group = ws.newBlock("group");
        if (ws.rendered) group.initSvg();
        setUpNewBlock(group);
        const conn = this.getInput(inputName).connection;
        let last = conn.targetBlock();
        while (last && last.getNextBlock()) last = last.getNextBlock();
        (last ? last.nextConnection : conn).connect(group.previousConnection);
        if (ws.rendered) {
          group.render();
          if (Blockly.renderManagement && Blockly.renderManagement.triggerQueuedRenders) Blockly.renderManagement.triggerQueuedRenders(ws);
          if (ToyBuilder.onBlockGrew) ToyBuilder.onBlockGrew(this.getRootBlock(), oldHeight);
        }
        return group;
      } finally {
        Blockly.Events.setGroup(false);
      }
    },
  };

  function triggerBlock(type, build, info, methods) {
    defineBlock(type, Object.assign({
      init() {
        const t = catalog.triggers[type];
        header(this, t.cls, t.defaultName);
        build.call(this);
        this.setColour(colours.trigger);
        this.infoTitle = t.cls;
        describe(this, info);
      },
    }, ADD_GROUP_METHODS, methods));
  }
  const groupSlot = (block, input, keyword) => block.appendStatementInput(input).setCheck("Group").appendField(keyword + ":")
    .appendField(new Blockly.FieldImage(icons.plus, 16, 16, "Add an action group", (f) => f.getSourceBlock().addGroupTo(input)), input + "_ADD");

  triggerBlock("trigger_button", function () {
    param(this.appendDummyInput(), "pin", pinField(), "PIN");
    addOptional(this, [randomSpec(), restartSpec("True")]);
    groupSlot(this, "GROUPS", "action_groups");
    this.setFieldValue("GP2", "PIN");
  }, "A push button connected between the pin and GND. Each press plays the next action group in action_groups." + OPTIONAL_HELP);

  triggerBlock("trigger_ir", function () {
    param(this.appendDummyInput(), "pin", pinField(), "PIN");
    addOptional(this, [randomSpec(), restartSpec("True")]);
    groupSlot(this, "GROUPS", "action_groups");
    this.setFieldValue("GP13", "PIN");
  }, "An IR sensor whose output is connected to the pin. It triggers when the output goes low." + OPTIONAL_HELP);

  triggerBlock("trigger_toggle", function () {
    param(this.appendDummyInput(), "pin", pinField(), "PIN");
    addOptional(this, [randomSpec(), restartSpec("False"), { name: "TOGGLE_BOTH", label: "toggle_both", field: boolField(), def: "True" }]);
    groupSlot(this, "GROUPS", "action_groups");
    this.setFieldValue("GP6", "PIN");
  }, "A toggle switch between the pin and GND that plays the same groups whichever way it's flipped. (To play different groups for on and off, use ToggleSwitch.)" + OPTIONAL_HELP +
     "\ntoggle_both: True triggers when the switch is flipped either way. False triggers only when it's switched off.");

  triggerBlock("trigger_switch", function () {
    param(this.appendDummyInput(), "pin", pinField(), "PIN");
    addOptional(this, [randomSpec()]);
    groupSlot(this, "ON", "on_action_groups");
    groupSlot(this, "OFF", "off_action_groups");
    this.setFieldValue("GP15", "PIN");
  }, "A toggle switch between the pin and GND, with different action groups for each direction. On means the switch connects the pin to GND.\n\nIn an instruction game, switch_d.on and switch_d.off can each be a target.\n\nClick (+) for more parameters:\nrandom_actions: True plays a random group each time. False plays the groups in order.");

  triggerBlock("trigger_ping", function () {
    const row = this.appendDummyInput();
    param(row, "trigger_pin", pinField(), "TRIG");
    param(row, "echo_pin", pinField(), "ECHO");
    param(row, "cutoff_distance", new Blockly.FieldNumber(8, 1, 400, 1), "CUTOFF");
    addOptional(this, [randomSpec(), restartSpec("True")]);
    groupSlot(this, "GROUPS", "action_groups");
    this.setFieldValue("GP4", "TRIG");
    this.setFieldValue("GP5", "ECHO");
  }, "An ultrasonic distance sensor (HC-SR04). It triggers when something comes closer than cutoff_distance (in cm).\n\ntrigger_pin and echo_pin: the pins connected to the sensor's Trig and Echo pins." + OPTIONAL_HELP);

  const gainSpec = () => ({ name: "GAIN", label: "gain", def: "33",
    field: new Blockly.FieldDropdown(["18", "23", "33", "38", "43", "48"].map((g) => [g, g])) });
  // An RFID reader can have named tags: each has a row "tag: dog  tag_ids: 92F88AEE"
  // and its own action_groups. The action_groups at the end are for any other tag.
  // Tag IDs are typed as the serial monitor shows them; "92:f8:8a:ee" becomes "92F88AEE".
  const tagIdsValidator = (text) => String(text).toUpperCase().split(/[\s,;]+/)
    .map((id) => id.replace(/[^0-9A-F]/g, "")).filter(Boolean).join(", ");
  const RFID_TAG_METHODS = {
    tagCount: 0,
    // [name, tag IDs] for each named tag
    tagRows() {
      const rows = [];
      for (let i = 0; i < this.tagCount; i++) rows.push([this.getFieldValue("TAGNAME" + i), this.getFieldValue("TAGIDS" + i)]);
      return rows;
    },
    // Rebuild the tag rows. (Groups in the tag lists must be taken out first: see changeTags.)
    setTags(rows) {
      for (let i = 0; i < this.tagCount; i++) { this.removeInput("TAGROW" + i); this.removeInput("TAG" + i); }
      this.tagCount = rows.length;
      rows.forEach(([name, ids], i) => {
        const row = this.appendDummyInput("TAGROW" + i);
        param(row, "tag", new Blockly.FieldTextInput(name, nameValidator), "TAGNAME" + i);
        param(row, "tag_ids", new Blockly.FieldTextInput(ids, tagIdsValidator), "TAGIDS" + i);
        row.appendField(new Blockly.FieldImage(icons.minus, 16, 16, "Remove this tag and its action groups", (f) => f.getSourceBlock().changeTags(i)), "TAGREMOVE" + i);
        this.appendStatementInput("TAG" + i).setCheck("Group").appendField("action_groups:")
          .appendField(new Blockly.FieldImage(icons.plus, 16, 16, "Add an action group", (f) => f.getSourceBlock().addGroupTo("TAG" + i)), "TAG" + i + "_ADD");
        this.moveInputBefore("TAGROW" + i, "ADDTAG");
        this.moveInputBefore("TAG" + i, "ADDTAG");
      });
      this.setFieldValue(rows.length ? "action_groups (any other tag):" : "action_groups:", "GROUPS_LABEL");
      if (this.rendered && this.queueRender) this.queueRender();
    },
    // Add a named tag (removeIndex null), or remove one and its action groups
    changeTags(removeIndex) {
      if (this.isInFlyout) return;
      const rows = this.tagRows();
      const lists = rows.map((row, i) => this.getInputTargetBlock("TAG" + i));
      const oldHeight = this.rendered ? this.getHeightWidth().height : 0;
      Blockly.Events.setGroup(true);       // one step to undo
      try {
        // Take the groups out, so they can go back in with their tags
        lists.forEach((b) => { if (b) b.unplug(); });
        const before = JSON.stringify(this.saveExtraState());
        let removed = null;
        if (removeIndex === null) {
          const taken = rows.map((r) => r[0]);
          rows.push([uniqueName("tag_a", taken), ""]);
          lists.push(null);
        } else {
          rows.splice(removeIndex, 1);
          removed = lists.splice(removeIndex, 1)[0];
        }
        this.setTags(rows);
        if (Blockly.Events.isEnabled()) Blockly.Events.fire(new Blockly.Events.BlockChange(this, "mutation", null, before, JSON.stringify(this.saveExtraState())));
        lists.forEach((b, i) => { if (b) this.getInput("TAG" + i).connection.connect(b.previousConnection); });
        if (removed) removed.dispose(false);
        if (this.rendered) {
          if (Blockly.renderManagement && Blockly.renderManagement.triggerQueuedRenders) Blockly.renderManagement.triggerQueuedRenders(this.workspace);
          if (ToyBuilder.onBlockGrew) ToyBuilder.onBlockGrew(this, oldHeight);
        }
      } finally {
        Blockly.Events.setGroup(false);
      }
    },
  };
  triggerBlock("trigger_rfid", function () {
    const row = this.appendDummyInput();
    param(row, "spi", new Blockly.FieldDropdown(() => deviceMenu(["hw_spi"])), "DEVICE");
    param(row, "rst_pin", pinField(), "RST_PIN");
    param(row, "cs_pin", pinField(), "CS_PIN");
    addOptional(this, [gainSpec(), randomSpec(), restartSpec("True")]);
    this.appendDummyInput("ADDTAG")
      .appendField(new Blockly.FieldImage(icons.plus, 16, 16, "Add a named tag", (f) => f.getSourceBlock().changeTags(null)))
      .appendField("add a named tag");
    this.appendStatementInput("GROUPS").setCheck("Group").appendField(new Blockly.FieldLabel("action_groups:"), "GROUPS_LABEL")
      .appendField(new Blockly.FieldImage(icons.plus, 16, 16, "Add an action group", (f) => f.getSourceBlock().addGroupTo("GROUPS")), "GROUPS_ADD");
    this.setFieldValue("GP14", "RST_PIN");
    this.setFieldValue("GP10", "CS_PIN");
  }, "An RC522 RFID reader. It triggers when a tag (a card, key fob or sticker) is put on the reader. Leaving the tag there doesn't trigger it again: take it off and put it back.\n\nspi: the SPI bus the reader is connected to (its SCK, MOSI and MISO pins). Several readers can share one.\nrst_pin: the pin connected to the reader's RST pin. Several readers can share one.\ncs_pin: the pin connected to the reader's SDA pin (also called CS). Each reader needs its own.\n\nPower the reader from 3.3V, not 5V." +
     "\n\nNamed tags: to play different action groups for different tags, click (+) by \"add a named tag\". Give the tag a name, like dog, and type its tag ID: put the tag on the reader and the serial monitor shows it, like \"rfid_reader read tag 92F88AEE\". Several tags can share a name: separate their IDs with commas. Each named tag has its own action_groups, and the last action_groups are for any other tag. In an instruction game, each named tag (like rfid_reader.dog) can be a target." +
     "\n\nClick (+) by the name for more parameters:\ngain: how sensitive the reader is, in dB. Raise it if tags aren't read through the toy's case; lower it if a tag very close to the reader is missed." +
     OPTIONAL_HELP.replace("\n\nClick (+) for more parameters:", ""), RFID_TAG_METHODS);

  triggerBlock("trigger_joystick", function () {
    const row = this.appendDummyInput();
    param(row, "up_pin", pinField(), "UP_PIN");
    param(row, "down_pin", pinField(), "DOWN_PIN");
    param(row, "left_pin", pinField(), "LEFT_PIN");
    param(row, "right_pin", pinField(), "RIGHT_PIN");
    addOptional(this, [randomSpec(), restartSpec("True")]);
    groupSlot(this, "UP", "up_action_groups");
    groupSlot(this, "DOWN", "down_action_groups");
    groupSlot(this, "LEFT", "left_action_groups");
    groupSlot(this, "RIGHT", "right_action_groups");
    this.setFieldValue("GP21", "UP_PIN");
    this.setFieldValue("GP20", "DOWN_PIN");
    this.setFieldValue("GP26", "LEFT_PIN");
    this.setFieldValue("GP28", "RIGHT_PIN");
  }, "A 4-way joystick: four switches, each between its pin and GND. Each direction plays its own action groups. Directions with no groups are left out of the code, and their pins aren't used.\n\nIn an instruction game, each direction (like joystick.up) can be a target." + OPTIONAL_HELP);

  // ---------- How the toy runs ----------
  // There's always one of these, chosen with "Run mode" above the blocks, so
  // they can't be deleted or copied.
  defineBlock("toy_run", {
    init() {
      header(this, "Toy", null).appendField("toy");
      this.appendDummyInput().appendField("triggers: every trigger");
      this.setColour(colours.run);
      this.setDeletable(false);
      this.infoTitle = "Toy";
      describe(this, "Runs the toy: it watches all the triggers, and when one is activated it plays that trigger's next action group.\n\nTo make an instruction game instead, choose Instruction game in Run mode, above the blocks.");
    },
  });

  // The game's streak rewards: each has a row "reward group for 3 in a row"
  // and a slot for the one group that plays as the reward. The slot's (+)
  // is hidden while it has a group. In the code they're
  // streak_rewards={3: well_done}.
  const STREAK_METHODS = {
    streakCount: 0,
    // The number in a row for each reward
    streakRows() {
      const rows = [];
      for (let i = 0; i < this.streakCount; i++) rows.push(this.getFieldValue("STREAKCOUNT" + i));
      return rows;
    },
    // Rebuild the reward rows. (Groups in them must be taken out first: see changeStreaks.)
    setStreaks(counts) {
      for (let i = 0; i < this.streakCount; i++) { this.removeInput("STREAKROW" + i); this.removeInput("STREAK" + i); }
      this.streakCount = counts.length;
      counts.forEach((count, i) => {
        this.appendDummyInput("STREAKROW" + i)
          .appendField("reward group for")
          .appendField(new Blockly.FieldNumber(count, 1, 99, 1), "STREAKCOUNT" + i)
          .appendField("in a row")
          .appendField(new Blockly.FieldImage(icons.minus, 16, 16, "Remove this reward and its group", (f) => f.getSourceBlock().changeStreaks(i)), "STREAKREMOVE" + i);
        this.appendStatementInput("STREAK" + i).setCheck("Group").appendField("reward group:")
          .appendField(new Blockly.FieldImage(icons.plus, 16, 16, "Add an action group", (f) => f.getSourceBlock().addGroupTo("STREAK" + i)), "STREAK" + i + "_ADD");
        this.moveInputBefore("STREAKROW" + i, "ADDSTREAK");
        this.moveInputBefore("STREAK" + i, "ADDSTREAK");
      });
      if (this.rendered && this.queueRender) this.queueRender();
    },
    // Each reward slot holds one group, so its (+) only shows while it's empty
    updateSlots() {
      let changed = false;
      for (let i = 0; i < this.streakCount; i++) {
        const add = this.getField("STREAK" + i + "_ADD");
        const show = !this.getInputTargetBlock("STREAK" + i);
        if (add && add.isVisible() !== show) { add.setVisible(show); changed = true; }
      }
      if (changed && this.rendered && this.queueRender) this.queueRender();
    },
    // Add a reward (removeIndex null), or remove one and its group
    changeStreaks(removeIndex) {
      if (this.isInFlyout) return;
      const counts = this.streakRows();
      const lists = counts.map((c, i) => this.getInputTargetBlock("STREAK" + i));
      const oldHeight = this.rendered ? this.getHeightWidth().height : 0;
      Blockly.Events.setGroup(true);       // one step to undo
      try {
        // Take the groups out, so they can go back in with their rewards
        lists.forEach((b) => { if (b) b.unplug(); });
        const before = JSON.stringify(this.saveExtraState());
        let removed = null;
        if (removeIndex === null) {
          counts.push(counts.length ? Math.min(99, Math.max(...counts) + 3) : 3);
          lists.push(null);
        } else {
          counts.splice(removeIndex, 1);
          removed = lists.splice(removeIndex, 1)[0];
        }
        this.setStreaks(counts);
        if (Blockly.Events.isEnabled()) Blockly.Events.fire(new Blockly.Events.BlockChange(this, "mutation", null, before, JSON.stringify(this.saveExtraState())));
        lists.forEach((b, i) => { if (b) this.getInput("STREAK" + i).connection.connect(b.previousConnection); });
        if (removed) removed.dispose(false);
        this.updateSlots();
        if (this.rendered) {
          if (Blockly.renderManagement && Blockly.renderManagement.triggerQueuedRenders) Blockly.renderManagement.triggerQueuedRenders(this.workspace);
          if (ToyBuilder.onBlockGrew) ToyBuilder.onBlockGrew(this, oldHeight);
        }
      } finally {
        Blockly.Events.setGroup(false);
      }
    },
  };

  defineBlock("game_run", Object.assign({
    init() {
      header(this, "InstructionGame", null).appendField("game");
      param(this.appendDummyInput(), "instruction_trigger", new Blockly.FieldDropdown(instructionMenu), "INSTRUCTIONS");
      this.appendDummyInput().appendField("triggers: every trigger");
      this.appendStatementInput("WRONG").setCheck("Group").appendField("wrong_answer_group:");
      this.appendDummyInput("ADDSTREAK")
        .appendField(new Blockly.FieldImage(icons.plus, 16, 16, "Add a reward for correct answers in a row", (f) => f.getSourceBlock().changeStreaks(null)))
        .appendField("add a reward group");
      this.setColour(colours.run);
      this.setDeletable(false);
      this.infoTitle = "Instruction game";
      describe(this, "An instruction game.\n\ninstruction_trigger: the trigger that gives the instructions, like \"Press the red button\". Each of its action groups gets a target row saying which trigger the user should activate.\n\nActivating the right trigger plays its action groups. A wrong answer plays wrong_answer_group (optional), or repeats the instruction if there isn't one." +
        "\n\nStreak rewards (optional): click (+) by \"add a reward group\" to play a reward for correct answers in a row, and give it one action group. With a reward group for 3 in a row, every 3rd correct answer in a row plays the reward group instead of the trigger's own action groups. You can add more rewards, like 3 and 7 in a row: the count keeps going towards the next reward, and starts again after the highest one. Only a wrong answer starts the count again." +
        "\n\nTo make a toy instead, choose Toy in Run mode, above the blocks.");
    },
  }, ADD_GROUP_METHODS, STREAK_METHODS));

  // ---------- The Add menus above the blocks ----------
  // Each item: [what it is, the block it adds]. The class name is added to the label.
  const menuItem = (text, type) => {
    const cls = (catalog.devices[type] || catalog.triggers[type] || catalog.actions[type] || { cls: "ActionGroup" }).cls;
    return { label: `${text} (${cls})`, type };
  };
  ToyBuilder.addMenus = [
    { id: "device", label: "Add shared device", colour: colours.hardware, items: [
      menuItem("MP3 player", "hw_mp3"), menuItem("LED strip", "hw_strip"), menuItem("Section of an LED strip", "hw_subset"),
      menuItem("Servo", "hw_servo"), menuItem("SPI bus, for RFID readers", "hw_spi"),
    ] },
    { id: "trigger", label: "Add trigger", colour: colours.trigger, items: [
      menuItem("Button", "trigger_button"), menuItem("IR sensor", "trigger_ir"), menuItem("Distance sensor", "trigger_ping"),
      menuItem("RFID reader", "trigger_rfid"), menuItem("Toggle switch: the same groups both ways", "trigger_toggle"),
      menuItem("Toggle switch: on groups and off groups", "trigger_switch"), menuItem("Joystick", "trigger_joystick"),
    ] },
    { id: "action", label: "Add action", colour: colours.action, items: [
      menuItem("Sound", "act_sound"), menuItem("Sound sequence", "act_sequence"), menuItem("LED animation", "act_animation"),
      menuItem("Custom LED animation", "act_custom_animation"), menuItem("Servo motion", "act_servo"), menuItem("LED", "act_led"),
      menuItem("Action group, shared by several triggers", "group"),
    ] },
  ];

  // ---------- Workspace behaviour ----------
  const allNames = (except) => blocksOf(NAMED_TYPES).filter((b) => b !== except).map((b) => b.getFieldValue("NAME"));

  // "song_1" -> "song_2"; "button_a" -> "button_b"; "joystick" -> "joystick_2"
  function uniqueName(name, taken) {
    if (!taken.includes(name)) return name;
    const letter = name.match(/^(.*_)([a-z])$/);
    if (letter) {
      for (let c = letter[2].charCodeAt(0) + 1; c <= 122; c++) {
        const candidate = letter[1] + String.fromCharCode(c);
        if (!taken.includes(candidate)) return candidate;
      }
    }
    const numbered = name.match(/^(.*?)_?(\d+)$/);
    const base = numbered ? numbered[1] : name;
    let n = numbered ? parseInt(numbered[2], 10) : 1;
    let candidate;
    do { n += 1; candidate = `${base}_${n}`; } while (taken.includes(candidate));
    return candidate;
  }

  // Pins used by blocks other than `except`
  ToyBuilder.usedPins = function (except) {
    const used = [];
    for (const b of blocksOf([...DEVICE_TYPES, ...ACTION_TYPES, ...TRIGGER_TYPES])) {
      if (b === except) continue;
      if (b.type === "hw_mp3") used.push(...b.getFieldValue("UART").split(","));
      if (b.type === "hw_spi") used.push(...b.getFieldValue("PINS").split(","));
      for (const field of Object.keys(ToyBuilder.PIN_FIELDS[b.type] || {})) used.push(b.getFieldValue(field));
    }
    return used;
  };

  // Set a dropdown that lists workspace things, refreshing its list first
  function setListedValue(block, field, value) {
    block.getField(field).getOptions(false);
    block.setFieldValue(value, field);
  }

  // A block that was just added (from the Add menus, or pasted): give it a
  // unique name and free pins, and pick the only device if there's one.
  function setUpNewBlock(block) {
    if (NAMED_TYPES.includes(block.type)) {
      block.setFieldValue(uniqueName(block.getFieldValue("NAME"), allNames(block)), "NAME");
    }
    const used = ToyBuilder.usedPins(block);
    const board = ToyBuilder.getBoard();
    if (block.type === "hw_mp3") {
      const pair = block.getFieldValue("UART").split(",");
      const usedUarts = blocksOf("hw_mp3").filter((b) => b !== block)
        .map((b) => (board.uartPairs.find(([tx, rx]) => `${tx},${rx}` === b.getFieldValue("UART")) || [])[2]);
      const current = board.uartPairs.find(([tx, rx]) => `${tx},${rx}` === pair.join(","));
      if (pair.some((p) => used.includes(p)) || (current && usedUarts.includes(current[2]))) {
        const free = board.uartPairs.find(([tx, rx, n]) => !used.includes(tx) && !used.includes(rx) && !usedUarts.includes(n));
        if (free) block.setFieldValue(`${free[0]},${free[1]}`, "UART");
      }
    }
    if (block.type === "hw_spi") {
      const set = block.getFieldValue("PINS").split(",");
      const usedBuses = blocksOf("hw_spi").filter((b) => b !== block)
        .map((b) => (board.spiPins.find((p) => p.slice(0, 3).join(",") === b.getFieldValue("PINS")) || [])[3]);
      const current = board.spiPins.find((p) => p.slice(0, 3).join(",") === set.join(","));
      if (set.some((p) => used.includes(p)) || (current && usedBuses.includes(current[3]))) {
        const free = board.spiPins.find((p) => p.slice(0, 3).every((x) => !used.includes(x)) && !usedBuses.includes(p[3]));
        if (free) block.setFieldValue(free.slice(0, 3).join(","), "PINS");
      }
      used.push(...block.getFieldValue("PINS").split(","));
    }
    for (const [field, role] of Object.entries(ToyBuilder.PIN_FIELDS[block.type] || {})) {
      // RFID readers share one RST pin: a new reader uses the other readers' one
      const otherReader = block.type === "trigger_rfid" && field === "RST_PIN" && blocksOf("trigger_rfid").find((b) => b !== block);
      if (otherReader) { block.setFieldValue(otherReader.getFieldValue("RST_PIN"), field); continue; }
      const pin = block.getFieldValue(field);
      if (used.includes(pin)) {
        const choices = (board.preferredPins[role] || []).concat(board.pins).filter((p) => p !== "LED" || board.builtinLed);
        const free = choices.find((p) => !used.includes(p));
        if (free) block.setFieldValue(free, field);
      }
      used.push(block.getFieldValue(field));
    }
    // Pick the device, if there's one to pick (whole strips before sections)
    const deviceTypes = ACTION_TYPES.includes(block.type) ? catalog.actions[block.type].devices
      : { hw_subset: ["hw_strip"], trigger_rfid: ["hw_spi"] }[block.type] || [];
    if (deviceTypes.length && block.getFieldValue("DEVICE") === NONE) {
      for (const type of deviceTypes) {
        const names = blocksOf(type).map((b) => b.getFieldValue("NAME")).sort((a, b) => a.localeCompare(b));
        if (names.length) { setListedValue(block, "DEVICE", names[0]); break; }
      }
    }
    // A new sound plays a new track: the lowest track number that no other
    // ActionSound on the same player uses. (Sound sequences don't count.)
    if (block.type === "act_sound") {
      const player = block.getFieldValue("DEVICE");
      const taken = new Set(blocksOf("act_sound").filter((b) => b !== block && b.getFieldValue("DEVICE") === player)
        .map((b) => Number(b.getFieldValue("TRACK"))));
      let track = 1;
      while (taken.has(track)) track++;
      block.setFieldValue(track, "TRACK");
    }
  }

  // When something with a name is renamed, update the blocks that refer to it
  function renameReferences(block, oldName, newName) {
    if (allNames(block).includes(oldName)) return;      // another block still has the old name
    const update = (types, field, match, value) => {
      for (const b of blocksOf(types)) if (match(b.getFieldValue(field))) setListedValue(b, field, value(b.getFieldValue(field)));
    };
    const same = (v) => v === oldName;
    if (ACTION_TYPES.includes(block.type)) {
      update(catalog.families[catalog.actions[block.type].family].useBlock, "ACTION", same, () => newName);
    }
    if (DEVICE_TYPES.includes(block.type)) {
      update(ACTION_TYPES.filter((t) => catalog.actions[t].devices.includes(block.type)), "DEVICE", same, () => newName);
      if (block.type === "hw_strip") update("hw_subset", "DEVICE", same, () => newName);
      if (block.type === "hw_spi") update("trigger_rfid", "DEVICE", same, () => newName);
    }
    if (block.type === "group") update("use_group", "GROUP", same, () => newName);
    if (TRIGGER_TYPES.includes(block.type)) {
      update("game_run", "INSTRUCTIONS", same, () => newName);
      update("group", "TARGET", (v) => v.split("|")[0] === oldName, (v) => [newName, ...v.split("|").slice(1)].join("|"));
    }
  }

  // Grey out "use" blocks left outside a group or trigger. (Groups can be on
  // their own, so Blockly's own version of this, which greys them out too,
  // isn't used.)
  const OUTSIDE = "toybuilder_outside";
  function checkOutside(ws, e) {
    if ((e.type !== Blockly.Events.BLOCK_MOVE && e.type !== Blockly.Events.BLOCK_CREATE) || !e.blockId) return;
    const block = ws.getBlockById(e.blockId);
    if (!block) return;
    const record = Blockly.Events.getRecordUndo();
    Blockly.Events.setRecordUndo(false);
    try {
      for (const b of block.getDescendants(false)) {
        const outside = INSIDE_ONLY_TYPES.includes(b.type) && !b.getSurroundParent() && !(ws.isDragging && ws.isDragging());
        if (b.hasDisabledReason(OUTSIDE) !== outside) b.setDisabledReason(outside, OUTSIDE);
      }
    } finally {
      Blockly.Events.setRecordUndo(record);
    }
  }

  ToyBuilder.setUpNewBlock = setUpNewBlock;

  ToyBuilder.attachWorkspaceBehaviour = function (ws) {
    ws.addChangeListener((e) => checkOutside(ws, e));
    ws.addChangeListener(function (e) {
      if (e.type === Blockly.Events.BLOCK_CREATE && e.recordUndo) {
        for (const id of e.ids) {
          const block = ws.getBlockById(id);
          if (block && !block.isInFlyout) setUpNewBlock(block);
        }
      }
      if (e.type === Blockly.Events.BLOCK_CHANGE && e.element === "field" && /^TAGNAME\d+$/.test(e.name || "")) {
        const reader = ws.getBlockById(e.blockId);
        if (reader && reader.type === "trigger_rfid" && !reader.tagRows().some(([n]) => n === e.oldValue)) {
          const name = reader.getFieldValue("NAME");
          for (const g of blocksOf("group")) {
            if (g.getFieldValue("TARGET") === `${name}|${e.oldValue}`) setListedValue(g, "TARGET", `${name}|${e.newValue}`);
          }
        }
      }
      if (e.type === Blockly.Events.BLOCK_CHANGE && e.element === "field" && e.name === "NAME") {
        const block = ws.getBlockById(e.blockId);
        if (block && NAMED_TYPES.includes(block.type)) renameReferences(block, e.oldValue, e.newValue);
      }
    });
  };

  // ---------- Saving and loading ----------
  ToyBuilder.PROJECT_VERSION = 5;

  ToyBuilder.saveProject = function (ws) {
    return { format: "toy-builder", version: ToyBuilder.PROJECT_VERSION, board: ToyBuilder.board, workspace: Blockly.serialization.workspaces.save(ws) };
  };

  // Every block in a saved workspace, including blocks inside other blocks
  function eachSavedBlock(state, fn) {
    const visit = (b, parent) => {
      if (!b) return;
      fn(b, parent);
      for (const input of Object.values(b.inputs || {})) visit(input.block, b);
      if (b.next) visit(b.next.block, parent);
    };
    for (const b of (state.blocks && state.blocks.blocks) || []) visit(b, null);
  }

  // Fields whose dropdowns list other blocks. They're set after all the
  // blocks are loaded, so the names they refer to exist by then.
  const LISTED_FIELDS = ["ACTION", "DEVICE", "TARGET", "INSTRUCTIONS", "GROUP"];

  ToyBuilder.loadProject = function (ws, project) {
    if (!project || project.format !== "toy-builder" || !project.workspace) {
      throw new Error("This isn't a Toy Code Builder project.");
    }
    if (project.version > ToyBuilder.PROJECT_VERSION) {
      throw new Error("This toy was made with a newer version of the builder. Reload the page to get the latest version.");
    }
    if (project.version !== ToyBuilder.PROJECT_VERSION) {
      throw new Error("This toy was made with a test version of the builder, and can't be opened in this one.");
    }
    const state = JSON.parse(JSON.stringify(project.workspace));
    ToyBuilder.board = catalog.boards[project.board] ? project.board : "pico";

    const later = [];
    eachSavedBlock(state, (b) => {
      if (!b.id) b.id = Blockly.utils.idGenerator.genUid();
      for (const field of LISTED_FIELDS) {
        if (b.fields && field in b.fields) {
          later.push([b.id, field, b.fields[field]]);
          delete b.fields[field];
        }
      }
    });

    ws.clear();
    Blockly.serialization.workspaces.load(state, ws);
    Blockly.Events.setRecordUndo(false);
    try {
      for (const [id, field, value] of later) {
        const block = ws.getBlockById(id);
        if (block && block.getField(field)) setListedValue(block, field, value);
      }
      for (const b of ws.getAllBlocks(false)) {
        if (b.refreshOptional) b.refreshOptional();
        if (b.refreshShape) b.refreshShape();
      }
    } finally {
      Blockly.Events.setRecordUndo(true);
    }
    ws.clearUndo();
  };

  // The project is stored on one comment line at the end of the generated code.py
  ToyBuilder.PROJECT_MARKER = "# TOY-BUILDER-PROJECT ";

  ToyBuilder.projectFromFileText = function (text) {
    const trimmed = text.trim();
    if (trimmed.startsWith("{")) return JSON.parse(trimmed);
    const line = text.split(/\r?\n/).find((l) => l.startsWith(ToyBuilder.PROJECT_MARKER));
    if (!line) throw new Error("This file wasn't made by the Toy Code Builder, so it can't be opened here.");
    return JSON.parse(line.slice(ToyBuilder.PROJECT_MARKER.length));
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
