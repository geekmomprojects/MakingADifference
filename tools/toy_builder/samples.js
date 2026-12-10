// Example projects. The builder opens with the first one, so there's a
// working toy to look at and change. Between them, the examples use every
// kind of block, and the tests generate code.py from each one and run it.

(function (root) {
  const ToyBuilder = root.ToyBuilder || (root.ToyBuilder = {});

  // ---- Helpers that build Blockly's saved-project format ----
  function chainBlocks(list) {
    if (list.length === 0) return undefined;
    const [first, ...rest] = list;
    const block = Object.assign({}, first);
    const next = chainBlocks(rest);
    if (next) block.next = { block: next };
    return block;
  }
  // use("sound", "song_1") -> a "use a sound" block
  const use = (family, name) => ({ type: `use_${family}`, fields: { ACTION: name } });
  // useGroup("celebrate") -> a "use group" block
  const useGroup = (name) => ({ type: "use_group", fields: { GROUP: name } });
  function group(name, seconds, uses, target) {
    const block = { type: "group", fields: { NAME: name, SECONDS: seconds } };
    if (target) block.fields.TARGET = target;
    // One oval slot per action, plus the empty one at the end
    block.extraState = { actions: uses.length + 1 };
    block.inputs = Object.fromEntries(uses.map((u, i) => ["ACTION" + i, { block: u }]));
    return block;
  }
  // A trigger block. slots: { GROUPS: [...groups] } (or ON/OFF, UP/DOWN/LEFT/RIGHT)
  function trigger(type, fields, slots) {
    const block = { type, fields: Object.assign({}, fields), inputs: {} };
    for (const [input, groups] of Object.entries(slots)) {
      const chained = chainBlocks(groups);
      if (chained) block.inputs[input] = { block: chained };
    }
    return block;
  }
  // A sound sequence: rows of [track, seconds]
  const sequence = (name, player, rows) => ({ type: "act_sequence", extraState: { tracks: rows.length },
    fields: Object.assign({ NAME: name, DEVICE: player }, ...rows.map(([t, s], i) => ({ ["TRACK" + i]: t, ["SECONDS" + i]: s }))) });
  // rgb(255, 0, 0) -> an animation's color fields
  const rgb = (r, g, b) => ({ COLOUR_R: r, COLOUR_G: g, COLOUR_B: b });
  const project = (blocks) => ({ format: "toy-builder", version: 5, board: "pico", workspace: { blocks: { languageVersion: 0, blocks } } });

  ToyBuilder.samples = {
    "Sounds and lights": project([
      { type: "hw_mp3", fields: { NAME: "mp3_player", UART: "GP8,GP9" } },
      { type: "hw_strip", fields: { NAME: "eyes", PIN: "GP27", COUNT: 9, BRIGHTNESS: 0.2 } },
      { type: "act_sound", fields: { NAME: "song_1", DEVICE: "mp3_player", TRACK: 1, DURATION: 0 } },
      { type: "act_sound", fields: { NAME: "song_2", DEVICE: "mp3_player", TRACK: 2, DURATION: 0 } },
      { type: "act_animation", fields: { NAME: "blue_chase", DEVICE: "eyes", PATTERN: "Chase", ...rgb(0, 0, 255), SPEED: 0.1 } },
      { type: "act_animation", fields: { NAME: "rainbow", DEVICE: "eyes", PATTERN: "Rainbow", ...rgb(255, 0, 0), SPEED: 0.05 } },
      { type: "act_led", fields: { NAME: "light", PIN: "LED" } },
      // A group on its own, used by both buttons
      group("celebrate", 8, [use("sound", "song_2"), use("animation", "rainbow")]),
      trigger("trigger_button", { NAME: "button_a", PIN: "GP2" }, {
        GROUPS: [group("chase_song", 5, [use("sound", "song_1"), use("animation", "blue_chase")]), useGroup("celebrate")],
      }),
      trigger("trigger_button", { NAME: "button_b", PIN: "GP3", ALLOW_RESTART: "False" }, {
        GROUPS: [group("glow", 3, [use("led", "light"), use("animation", "rainbow")]), useGroup("celebrate")],
      }),
      { type: "toy_run" },
    ]),

    "Press the right button (game)": project([
      { type: "hw_mp3", fields: { NAME: "mp3_player", UART: "GP8,GP9" } },
      { type: "hw_strip", fields: { NAME: "lights", PIN: "GP27", COUNT: 9, BRIGHTNESS: 0.2 } },
      { type: "act_sound", fields: { NAME: "press_red", DEVICE: "mp3_player", TRACK: 1, DURATION: 0 } },
      { type: "act_sound", fields: { NAME: "press_blue", DEVICE: "mp3_player", TRACK: 2, DURATION: 0 } },
      { type: "act_sound", fields: { NAME: "you_pressed_red", DEVICE: "mp3_player", TRACK: 3, DURATION: 0 } },
      { type: "act_sound", fields: { NAME: "you_pressed_blue", DEVICE: "mp3_player", TRACK: 4, DURATION: 0 } },
      { type: "act_sound", fields: { NAME: "try_again", DEVICE: "mp3_player", TRACK: 5, DURATION: 0 } },
      { type: "act_animation", fields: { NAME: "red_chase", DEVICE: "lights", PATTERN: "Chase", ...rgb(255, 0, 0), SPEED: 0.1 } },
      { type: "act_animation", fields: { NAME: "blue_chase", DEVICE: "lights", PATTERN: "Chase", ...rgb(0, 0, 255), SPEED: 0.1 } },
      { type: "act_animation", fields: { NAME: "rainbow", DEVICE: "lights", PATTERN: "Rainbow", ...rgb(255, 0, 0), SPEED: 0.05 } },
      trigger("trigger_button", { NAME: "button_a", PIN: "GP2", RANDOM: "True" }, {
        GROUPS: [group("ask_red", 4, [use("sound", "press_red")], "button_red"),
                 group("ask_blue", 4, [use("sound", "press_blue")], "button_blue")],
      }),
      trigger("trigger_button", { NAME: "button_red", PIN: "GP3" }, {
        GROUPS: [group("red_correct", 4, [use("sound", "you_pressed_red"), use("animation", "red_chase")])],
      }),
      trigger("trigger_button", { NAME: "button_blue", PIN: "GP6" }, {
        GROUPS: [group("blue_correct", 4, [use("sound", "you_pressed_blue"), use("animation", "blue_chase")])],
      }),
      { type: "game_run", fields: { INSTRUCTIONS: "button_a" },
        inputs: { WRONG: { block: group("wrong_answer", 3, [use("sound", "try_again"), use("animation", "rainbow")]) } } },
    ]),

    "Two strips, a servo and a joystick": project([
      { type: "hw_mp3", fields: { NAME: "mp3_player", UART: "GP8,GP9" } },
      { type: "hw_strip", fields: { NAME: "eyes", PIN: "GP27", COUNT: 12, BRIGHTNESS: 0.3 } },
      { type: "hw_strip", fields: { NAME: "base", PIN: "GP10", COUNT: 30, BRIGHTNESS: 0.2 } },
      // The two halves of the base strip, so each can have its own animation
      { type: "hw_subset", fields: { NAME: "base_left", DEVICE: "base", START: 0, END: 15 } },
      { type: "hw_subset", fields: { NAME: "base_right", DEVICE: "base", START: 15, END: 30 } },
      { type: "hw_servo", fields: { NAME: "arm", PIN: "GP12" } },
      { type: "act_animation", fields: { NAME: "red_comet", DEVICE: "eyes", PATTERN: "Comet", ...rgb(255, 0, 0), SPEED: 0.05,
        OPT_Comet_tail_length: 5, OPT_Comet_bounce: "True" } },
      { type: "act_animation", fields: { NAME: "right_sparkle", DEVICE: "base_right", PATTERN: "Sparkle", ...rgb(255, 150, 0), SPEED: 0.1 } },
      // A pattern that isn't in the LED animation block's list
      { type: "act_custom_animation", fields: { NAME: "left_chase", DEVICE: "base_left", CLASS: "CustomColorChase",
        ARGS: "speed=0.1, colors=[(255, 0, 0), (0, 255, 0)], size=3", MODULE: "adafruit_led_animation.animation.customcolorchase" } },
      { type: "act_animation", fields: { NAME: "base_rainbow", DEVICE: "base", PATTERN: "Rainbow", ...rgb(255, 0, 0), SPEED: 0.05 } },
      { type: "act_animation", fields: { NAME: "green_pulse", DEVICE: "base", PATTERN: "Pulse", ...rgb(0, 255, 0), SPEED: 0.1 } },
      { type: "act_servo", fields: { NAME: "wave", DEVICE: "arm", START: 20, END: 160, PERIOD: 3 } },
      { type: "act_servo", fields: { NAME: "nod", DEVICE: "arm", START: 80, END: 110, PERIOD: 1 } },
      sequence("tune", "mp3_player", [[1, 2], [2, 2], [3, 2]]),
      group("nod_only", 2, [use("servo", "nod")]),
      trigger("trigger_joystick", { NAME: "joystick", UP_PIN: "GP21", DOWN_PIN: "GP20", LEFT_PIN: "GP26", RIGHT_PIN: "GP28" }, {
        UP:   [group("wave_hello", 4, [use("servo", "wave"), use("animation", "red_comet")])],
        DOWN: [group("nod_rainbow", 4, [use("servo", "nod"), use("animation", "base_rainbow")])],
        LEFT: [group("sing", 7, [use("sound", "tune"), use("animation", "green_pulse")])],
        RIGHT: [useGroup("nod_only")],
      }),
      trigger("trigger_switch", { NAME: "switch_d", PIN: "GP15" }, {
        ON:  [group("light_show", 5, [use("animation", "red_comet"), use("animation", "left_chase"), use("animation", "right_sparkle")])],
        OFF: [useGroup("nod_only")],
      }),
      { type: "toy_run" },
    ]),

    "Every kind of trigger": project([
      { type: "hw_mp3", fields: { NAME: "mp3_player", UART: "GP0,GP1" } },
      { type: "hw_mp3", fields: { NAME: "voice", UART: "GP8,GP9" } },
      { type: "hw_spi", fields: { NAME: "spi", PINS: "GP18,GP19,GP16" } },
      { type: "act_sound", fields: { NAME: "beep", DEVICE: "mp3_player", TRACK: 7, DURATION: 1.5 } },
      { type: "act_sound", fields: { NAME: "boop", DEVICE: "mp3_player", TRACK: 8, DURATION: 0 } },
      { type: "act_sound", fields: { NAME: "hello", DEVICE: "voice", TRACK: 1, DURATION: 0 } },
      { type: "act_led", fields: { NAME: "light", PIN: "LED" } },
      { type: "act_led", fields: { NAME: "red_led", PIN: "GP7" } },
      trigger("trigger_button", { NAME: "button_a", PIN: "GP2" }, { GROUPS: [group("blink", 2, [use("led", "light")])] }),
      trigger("trigger_ir", { NAME: "ir_sensor", PIN: "GP13" }, { GROUPS: [group("beep_red", 2, [use("sound", "beep"), use("led", "red_led")])] }),
      trigger("trigger_toggle", { NAME: "toggle_c", PIN: "GP6", TOGGLE_BOTH: "False" }, { GROUPS: [group("boop_only", 3, [use("sound", "boop")])] }),
      trigger("trigger_ping", { NAME: "ping_sensor", TRIG: "GP4", ECHO: "GP5", CUTOFF: 10, RANDOM: "True" }, {
        GROUPS: [group("beep_only", 2, [use("sound", "beep")]), group("boop_hello", 2, [use("sound", "boop"), use("sound", "hello"), use("led", "light")])],
      }),
      trigger("trigger_switch", { NAME: "switch_d", PIN: "GP15" }, {
        ON: [group("red_on", 2, [use("led", "red_led")])], OFF: [useGroup("blink")],
      }),
      // A named tag, star, plays its own group; any other tag plays tag_hello
      Object.assign(trigger("trigger_rfid", { NAME: "rfid_reader", DEVICE: "spi", RST_PIN: "GP14", CS_PIN: "GP10", GAIN: "38",
        TAGNAME0: "star", TAGIDS0: "92F88AEE, 81DFA7A4" }, {
        TAG0: [group("star_beep", 2, [use("sound", "beep"), use("led", "red_led")])],
        GROUPS: [group("tag_hello", 2, [use("sound", "hello")])],
      }), { extraState: { tags: [["star", "92F88AEE, 81DFA7A4"]] } }),
      { type: "toy_run" },
    ]),
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
