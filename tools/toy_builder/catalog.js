// The facts the Toy Code Builder needs about the boards and the library:
// pins, colours, icons, animation patterns, the kinds of action and device,
// and which files each feature needs on the Pico.
//
// The blocks (blocks.js) and the code generator (generator.js) both read
// this file, so most additions start here:
//   - a new animation pattern: add it to `animations`
//   - a new board: add it to `boards`

(function (root) {
  const ToyBuilder = root.ToyBuilder || (root.ToyBuilder = {});

  // Small white icons drawn on blocks (paths from Google's Material icons)
  const icon = (path) => "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="white" d="${path}"/></svg>`);
  // A white (+) or (-) in a circle, for the buttons that show more of a block
  const circle = (inner) => "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="white" stroke-width="2"/>${inner}</svg>`);
  const icons = {
    plus:  circle('<path d="M12 7v10M7 12h10" stroke="white" stroke-width="2.4" stroke-linecap="round"/>'),
    minus: circle('<path d="M7 12h10" stroke="white" stroke-width="2.4" stroke-linecap="round"/>'),
    // The handle that a "use" oval is dragged out of: a small white oval with dots
    handle: "data:image/svg+xml," + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 20"><rect x="1.5" y="1.5" width="33" height="17" rx="8.5" fill="white" fill-opacity="0.25" stroke="white" stroke-width="2"/>' +
      '<circle cx="12" cy="10" r="1.8" fill="white"/><circle cx="18" cy="10" r="1.8" fill="white"/><circle cx="24" cy="10" r="1.8" fill="white"/></svg>'),
    note:  icon("M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"),
    notes: icon("M21 3v12.5a3.5 3.5 0 1 1-2-3.15V7.3l-8 1.6v8.6a3.5 3.5 0 1 1-2-3.15V5z"),
    bulb:  icon("M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7z"),
    dot:   icon("M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 13h2c.55 0 1-.45 1-1s-.45-1-1-1H2c-.55 0-1 .45-1 1s.45 1 1 1zm18 0h2c.55 0 1-.45 1-1s-.45-1-1-1h-2c-.55 0-1 .45-1 1s.45 1 1 1zM11 2v2c0 .55.45 1 1 1s1-.45 1-1V2c0-.55-.45-1-1-1s-1 .45-1 1zm0 18v2c0 .55.45 1 1 1s1-.45 1-1v-2c0-.55-.45-1-1-1s-1 .45-1 1z"),
    gear:  icon("M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"),
  };

  // An optional animation setting: its name in the library, its default, and its type
  const opt = (name, def, type) => ({ name, def, type: type || (typeof def === "boolean" ? "bool" : "int") });

  ToyBuilder.catalog = {
    icons,

    // Block colours
    colours: {
      hardware: "#2a7a8c",
      action:   "#b8621b",     // the Actions menu
      group:    "#7468c9",
      trigger:  "#5b4fb0",
      run:      "#3f4d55",
      unknown:  "#8a8f8c",     // a block that names something that doesn't exist
    },

    // ---- Boards ----
    // Each board lists the pins the builder offers, and which pins it tries
    // first for each kind of hardware. To add a board, add an entry here.
    boards: {
      pico: {
        label: "Raspberry Pi Pico",
        pins: [
          "GP0", "GP1", "GP2", "GP3", "GP4", "GP5", "GP6", "GP7", "GP8", "GP9",
          "GP10", "GP11", "GP12", "GP13", "GP14", "GP15", "GP16", "GP17", "GP18",
          "GP19", "GP20", "GP21", "GP22", "GP26", "GP27", "GP28",
        ],
        builtinLed: true,
        // The board's header pins, by physical pin number (pin 1 first), for
        // the wiring diagram. Pins 1-20 run down the left side (USB at the
        // top) and pins 21-40 run up the right side.
        header: [
          "GP0", "GP1", "GND", "GP2", "GP3", "GP4", "GP5", "GND", "GP6", "GP7",
          "GP8", "GP9", "GND", "GP10", "GP11", "GP12", "GP13", "GND", "GP14", "GP15",
          "GP16", "GP17", "GND", "GP18", "GP19", "GP20", "GP21", "GND", "GP22", "RUN",
          "GP26", "GP27", "GND", "GP28", "ADC_VREF", "3V3", "3V3_EN", "GND", "VSYS", "VBUS",
        ],
        // Where the power each part needs comes from, for the wiring list
        power: {
          "3V3": "3V3 (pin 36)",
          "5V": "VBUS (pin 40) when the Pico is powered by USB, or the breakout board's 5V",
          "GND": "GND (any GND pin)",
        },
        // TX/RX pairs that work together as a UART (for MP3 players), and
        // which of the board's UARTs each pair belongs to. Two MP3 players
        // need pairs from different UARTs, so the Pico can have at most two.
        uartPairs: [["GP8", "GP9", 1], ["GP0", "GP1", 0], ["GP4", "GP5", 1], ["GP12", "GP13", 0], ["GP16", "GP17", 0], ["GP20", "GP21", 1]],
        // Clock/MOSI/MISO sets that work together as an SPI bus (for RFID
        // readers), and which of the board's SPI buses each set belongs to
        spiPins: [["GP18", "GP19", "GP16", 0], ["GP2", "GP3", "GP4", 0], ["GP10", "GP11", "GP12", 1], ["GP14", "GP15", "GP8", 1]],
        // Pins tried first (in order) when a new block needs a free pin
        preferredPins: {
          button: ["GP2", "GP3", "GP6", "GP7", "GP15", "GP13", "GP10", "GP11", "GP14"],
          strip:  ["GP27", "GP26", "GP10", "GP11"],
          servo:  ["GP12", "GP13", "GP10", "GP11", "GP14"],
          trig:   ["GP4", "GP17"],
          echo:   ["GP5", "GP22"],
          stick:  ["GP21", "GP20", "GP26", "GP28"],
          led:    ["LED", "GP2", "GP3", "GP6", "GP7"],
          rst:    ["GP14"],
          cs:     ["GP10", "GP11", "GP20", "GP21"],
        },
      },
    },

    // LED animation patterns from the Adafruit LED Animation library
    // (checked against version 2.12.6).
    //   speed / colour: whether the pattern uses that setting
    //   options: settings shown with the block's (+), with the library's
    //            default for each (type: "int", "number" or "bool")
    // The class is imported from adafruit_led_animation.animation.<lower-case name>.
    animations: {
      Blink:          { speed: true,  colour: true,  options: [] },
      Chase:          { speed: true,  colour: true,  options: [opt("size", 2), opt("spacing", 3), opt("reverse", false)] },
      ColorCycle:     { speed: true,  colour: false, options: [] },
      Comet:          { speed: true,  colour: true,  options: [opt("tail_length", 0), opt("reverse", false), opt("bounce", false)] },
      Pacman:         { speed: true,  colour: true,  options: [] },
      Pulse:          { speed: true,  colour: true,  options: [opt("period", 5, "number")] },
      Rainbow:        { speed: true,  colour: false, options: [opt("period", 5, "number")] },
      RainbowChase:   { speed: true,  colour: false, options: [opt("size", 2), opt("spacing", 3), opt("reverse", false)] },
      RainbowComet:   { speed: true,  colour: false, options: [opt("tail_length", 10), opt("reverse", false), opt("bounce", false)] },
      RainbowSparkle: { speed: true,  colour: false, options: [opt("period", 5, "number")] },
      Solid:          { speed: false, colour: true,  options: [] },
      Sparkle:        { speed: true,  colour: true,  options: [opt("num_sparkles", 1)] },
      SparklePulse:   { speed: true,  colour: true,  options: [opt("period", 5, "number")] },
    },
    // The module an animation class is in: its name in lower case, except for one
    animationModule: (pattern) => "adafruit_led_animation.animation." + ({ MulticolorComet: "multicolor_comet" }[pattern] || pattern.toLowerCase()),

    // ---- Shared devices (hardware blocks) ----
    //   cls:   the Python class shown on the block
    //   why:   why two actions in one group can't share it
    devices: {
      hw_mp3:    { cls: "DYPlayer",          label: "MP3 player",        defaultName: "mp3_player", why: "it can only play one track at a time" },
      hw_strip:  { cls: "neopixel.NeoPixel", label: "LED strip",         defaultName: "strip_1",    why: "only one animation can run on it at a time" },
      hw_subset: { cls: "PixelSubset",       label: "LED strip section", defaultName: "section_1",  why: "only one animation can run on it at a time" },
      hw_servo:  { cls: "servo.Servo",       label: "servo",             defaultName: "servo_1",    why: "it can only follow one motion at a time" },
      hw_spi:    { cls: "busio.SPI",         label: "SPI bus",           defaultName: "spi",        why: "" },
    },

    // ---- Actions ----
    // Actions are grouped into families. Each family has one "use" block
    // (the oval that goes inside a group), with its own colour and icon.
    //   devices: the kinds of shared device the action can use (or none)
    families: {
      sound:     { label: "sound",     useBlock: "use_sound",     colour: "#c4561a", icon: icons.note, none: "(no sounds yet)" },
      animation: { label: "animation", useBlock: "use_animation", colour: "#b0306e", icon: icons.dot,  none: "(no animations yet)" },
      servo:     { label: "motion",    useBlock: "use_servo",     colour: "#3f6aa8", icon: icons.gear, none: "(no motions yet)" },
      led:       { label: "LED",       useBlock: "use_led",       colour: "#8a6d00", icon: icons.bulb, none: "(no LEDs yet)" },
    },
    actions: {
      act_sound:     { cls: "ActionSound",         defaultName: "song_1",   family: "sound",     icon: icons.note,  devices: ["hw_mp3"],   module: "action_object.action_sound" },
      act_sequence:  { cls: "ActionSoundSequence", defaultName: "tune_1",   family: "sound",     icon: icons.notes, devices: ["hw_mp3"],   module: "action_object.action_sound_sequence" },
      act_animation: { cls: "ActionAnimation",     defaultName: "lights_1", family: "animation", icon: icons.dot,   devices: ["hw_strip", "hw_subset"], module: "action_object.action_animation" },
      act_custom_animation: { cls: "ActionAnimation", defaultName: "custom_1", family: "animation", icon: icons.dot, devices: ["hw_strip", "hw_subset"], module: "action_object.action_animation" },
      act_servo:     { cls: "ActionServo",         defaultName: "motion_1", family: "servo",     icon: icons.gear,  devices: ["hw_servo"], module: "action_object.action_servo" },
      act_led:       { cls: "ActionLED",           defaultName: "led_1",    family: "led",       icon: icons.bulb,  devices: [],           module: "action_object.action_led" },
    },

    // ---- Triggers ----
    //   cls / module: the Python class and where it's imported from
    //   slots: [input, target, keyword] for each list of action groups:
    //          the block input that holds them, the attribute that names it
    //          as a target in an instruction game ("" = the trigger itself,
    //          "up" = joystick.up), and the keyword it's passed as
    triggers: {
      trigger_button:   { cls: "ButtonTrigger", module: "trigger_object.button_trigger", defaultName: "button_a",    slots: [["GROUPS", "", "action_groups"]] },
      trigger_ir:       { cls: "IrTrigger",     module: "trigger_object.ir_trigger",     defaultName: "ir_sensor",   slots: [["GROUPS", "", "action_groups"]] },
      trigger_toggle:   { cls: "ToggleTrigger", module: "trigger_object.toggle_trigger", defaultName: "toggle_c",    slots: [["GROUPS", "", "action_groups"]] },
      trigger_switch:   { cls: "ToggleSwitch",  module: "trigger_object.toggle_switch",  defaultName: "switch_d",    slots: [["ON", "on", "on_action_groups"], ["OFF", "off", "off_action_groups"]] },
      trigger_ping:     { cls: "PingTrigger",   module: "trigger_object.ping_trigger",   defaultName: "ping_sensor", slots: [["GROUPS", "", "action_groups"]] },
      trigger_rfid:     { cls: "RfidTrigger",   module: "trigger_object.rfid_trigger",   defaultName: "rfid_reader", slots: [["GROUPS", "", "action_groups"]] },
      trigger_joystick: { cls: "Joystick",      module: "trigger_object.joystick",       defaultName: "joystick",    slots: [["UP", "up", "up_action_groups"], ["DOWN", "down", "down_action_groups"], ["LEFT", "left", "left_action_groups"], ["RIGHT", "right", "right_action_groups"]] },
    },

    // How each kind of part is wired, for the wiring list: the power it
    // needs ("3V3", "5V" or none), and a note
    wiring: {
      hw_mp3:           { power: "5V",  note: "Set the player's DIP switches to 1 = low, 2 = low, 3 = high." },
      hw_strip:         { power: "5V",  note: "" },
      hw_servo:         { power: "5V",  note: "Power the servo from 5V, not 3.3V." },
      hw_spi:           { power: "",    note: "Every RFID reader on the bus connects to these three pins." },
      act_led:          { power: "",    note: "The LED's long leg goes to the pin; its short leg goes through a resistor (about 330 ohms) to GND." },
      trigger_button:   { power: "",    note: "The button goes between the pin and GND. No resistor needed." },
      trigger_toggle:   { power: "",    note: "The switch goes between the pin and GND." },
      trigger_switch:   { power: "",    note: "The switch goes between the pin and GND." },
      trigger_ir:       { power: "3V3", note: "The sensor's output goes to the pin." },
      trigger_ping:     { power: "5V",  note: "The Pico's pins take 3.3V at most: use a 3.3V sensor (like the HC-SR04P), or a voltage divider on echo." },
      trigger_rfid:     { power: "3V3", note: "Power the reader from 3.3V, not 5V. It also connects to its SPI bus's pins." },
      trigger_joystick: { power: "",    note: "Each switch goes between its pin and GND (one common wire to GND)." },
    },

    // Files each feature needs in the Pico's lib folder
    picoFiles: {
      always:    ["toy.py", "action_object/ (folder)", "trigger_object/ (folder)", "adafruit_debouncer.mpy", "adafruit_ticks.mpy"],
      hw_mp3:    ["dyplayer.py"],
      hw_strip:  ["neopixel.mpy", "adafruit_led_animation/ (folder)"],
      hw_servo:  ["adafruit_motor/ (folder)"],
      trigger_ping: ["adafruit_hcsr04.mpy"],
      trigger_rfid: ["rc522.py"],
    },
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
