// The facts the Toy Code Builder needs about the board and the library:
// which pins exist, which colours and animations to offer, and which files
// each feature needs on the Pico.
//
// To add an animation pattern, add an entry to `animations`. The blocks
// (blocks.js) and the code generator (generator.js) both read this file.

(function (root) {
  const ToyBuilder = root.ToyBuilder || (root.ToyBuilder = {});

  // Small white icons drawn on blocks (paths from Google's Material icons)
  const icon = (path) => "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="white" d="${path}"/></svg>`);
  const icons = {
    note:  icon("M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"),
    bulb:  icon("M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7z"),
    dot:   icon("M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 13h2c.55 0 1-.45 1-1s-.45-1-1-1H2c-.55 0-1 .45-1 1s.45 1 1 1zm18 0h2c.55 0 1-.45 1-1s-.45-1-1-1h-2c-.55 0-1 .45-1 1s.45 1 1 1zM11 2v2c0 .55.45 1 1 1s1-.45 1-1V2c0-.55-.45-1-1-1s-1 .45-1 1zm0 18v2c0 .55.45 1 1 1s1-.45 1-1v-2c0-.55-.45-1-1-1s-1 .45-1 1z"),
    gear:  icon("M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"),
  };

  ToyBuilder.catalog = {
    icons,

    // Block colours, matching the kinds of block
    colours: {
      hardware: "#2a7a8c",
      action:   "#b8621b",     // the Actions menu; each kind of action has its own colour below
      trigger:  "#5b4fb0",
      group:    "#7468c9",
      unknown:  "#8a8f8c",     // a reference to an action that doesn't exist
    },

    // Each kind of action has its own colour and icon, so it's easy to tell
    // them apart. "uses" is the shared device it needs: two actions that use
    // the same device can't play in the same group.
    actionKinds: {
      act_sound:     { label: "sound",     colour: "#c4561a", icon: icons.note, uses: "mp3" },
      act_animation: { label: "animation", colour: "#b0306e", icon: icons.dot,  uses: "strip" },
      act_led:       { label: "LED",       colour: "#8a6d00", icon: icons.bulb, uses: null },
    },

    // Shared devices, and why only one action at a time can use each
    devices: {
      mp3:   { name: "the MP3 player", why: "it can only play one track at a time" },
      strip: { name: "the LED strip",  why: "only one animation can run on it at a time" },
    },

    // GPIO pins on a Raspberry Pi Pico (GP23-GP25 are used inside the board)
    pins: [
      "GP0", "GP1", "GP2", "GP3", "GP4", "GP5", "GP6", "GP7", "GP8", "GP9",
      "GP10", "GP11", "GP12", "GP13", "GP14", "GP15", "GP16", "GP17", "GP18",
      "GP19", "GP20", "GP21", "GP22", "GP26", "GP27", "GP28",
    ],

    // Pins tried in this order when a new button or LED needs a free pin
    preferredButtonPins: ["GP16", "GP17", "GP18", "GP19", "GP15", "GP14", "GP13", "GP10", "GP11"],

    // TX/RX pairs that work together as a UART (for the MP3 player)
    uartPairs: [
      ["GP0", "GP1"], ["GP4", "GP5"], ["GP8", "GP9"],
      ["GP12", "GP13"], ["GP16", "GP17"], ["GP20", "GP21"],
    ],

    // Colours offered for LED animations: [name shown, (red, green, blue)]
    ledColours: [
      ["red",    [255, 0, 0]],
      ["orange", [255, 100, 0]],
      ["yellow", [255, 200, 0]],
      ["green",  [0, 255, 0]],
      ["cyan",   [0, 255, 255]],
      ["blue",   [0, 0, 255]],
      ["purple", [160, 0, 255]],
      ["pink",   [255, 60, 150]],
      ["white",  [255, 255, 255]],
    ],

    // LED animation patterns from the Adafruit LED Animation library.
    //   module:    where the class is imported from
    //   speed:     whether the pattern uses the speed setting
    //   colour:    whether the pattern uses the colour setting
    animations: {
      Solid:   { module: "adafruit_led_animation.animation.solid",   speed: false, colour: true  },
      Blink:   { module: "adafruit_led_animation.animation.blink",   speed: true,  colour: true  },
      Chase:   { module: "adafruit_led_animation.animation.chase",   speed: true,  colour: true  },
      Comet:   { module: "adafruit_led_animation.animation.comet",   speed: true,  colour: true  },
      Pulse:   { module: "adafruit_led_animation.animation.pulse",   speed: true,  colour: true  },
      Rainbow: { module: "adafruit_led_animation.animation.rainbow", speed: true,  colour: false },
    },

    // Files each feature needs in the Pico's lib folder
    picoFiles: {
      always:  ["toy.py", "action_object/ (folder)", "trigger_object/ (folder)"],
      buttons: ["adafruit_debouncer.mpy", "adafruit_ticks.mpy"],
      mp3:     ["dyplayer.py"],
      strip:   ["neopixel.mpy", "adafruit_led_animation/ (folder)"],
    },
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
