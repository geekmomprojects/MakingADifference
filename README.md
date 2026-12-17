# MakingADifference

CircuitPython code for interactive toys built on a Raspberry Pi Pico.

When someone provides input such as pressing a button or waving a hand in front of a sensor, the toy
responds. It might play a sound, light up LEDs, or move a motor, or do several
of these at once.

## How it works

A toy is made of three kinds of objects:

```
Trigger            →   ActionGroup                →   Action
(something the         (actions that play together    (one thing a peripheral does:
 user activates:        for a set number of seconds)   play a track, run an LED
 button, sensor...)                                    animation, move a servo...)
```

- An **Action** is one thing a peripheral does, like the mp3 player playing track 3 or an led string displaying a rainbow animation.
- An **ActionGroup** is a set of actions that start together, play for a set
  number of seconds, then stop together.
- A **Trigger** is a button, switch or sensor. It has a list of action groups.
  Each time it is activated, it plays the next group in its list, or a random
  group if `random_actions=True`.
- A **Toy** watches all the triggers and plays the right action group when one
  is activated. Only one trigger plays at a time.

## A first toy

This toy plays track 1 and runs a rainbow animation for 5 seconds when the
button is pressed:

```python
import board
import busio
import neopixel
from adafruit_led_animation.animation.rainbow import Rainbow

from dyplayer import DYPlayer
from action_object.action_sound import ActionSound
from action_object.action_animation import ActionAnimation
from action_object.action_group import ActionGroup
from trigger_object.button_trigger import ButtonTrigger
from toy import Toy

# Set up the hardware
player = DYPlayer(uart=busio.UART(board.GP8, board.GP9, baudrate=9600))
pixels = neopixel.NeoPixel(board.GP27, 9, brightness=0.2, auto_write=False)

# Create the actions
song    = ActionSound(player, 1)
rainbow = ActionAnimation(Rainbow(pixels, speed=0.1))

# Create a trigger with one action group: play both actions for 5 seconds
button = ButtonTrigger("Button", board.GP2, [ActionGroup(5, song, rainbow)])

# Run the toy
toy = Toy([button])
toy.run()
```

## Getting started

1. **Install CircuitPython on the Pico.** Download it from
   [circuitpython.org/board/raspberry_pi_pico](https://circuitpython.org/board/raspberry_pi_pico/).
   Hold the BOOTSEL button while plugging the Pico in, then drag the `.uf2`
   file onto the `RPI-RP2` drive. The Pico restarts as a drive called
   **CIRCUITPY**.
2. **Copy this library to the Pico.** Copy everything in this repository's
   `lib` folder into the `lib` folder on CIRCUITPY.
3. **Copy the Adafruit libraries to the Pico.** Download the Adafruit library
   bundle that matches your CircuitPython version from
   [circuitpython.org/libraries](https://circuitpython.org/libraries). Copy these
   from the bundle's `lib` folder into CIRCUITPY's `lib` folder:

   | Library | Needed for |
   |---|---|
   | `adafruit_debouncer.mpy` and `adafruit_ticks.mpy` | buttons, switches, sensors |
   | `adafruit_hcsr04.mpy` | ping (distance) sensor |
   | `adafruit_motor` (folder) | servos |
   | `neopixel.mpy` | LED strips |
   | `adafruit_led_animation` (folder) | LED animations |

   If the Pico reports `ImportError: no module named ...`, find that name in
   the bundle and copy it too.
4. **Run an example.** Copy an example from `examples/toys` to CIRCUITPY and
   rename it `code.py`. The Pico runs `code.py` every time it starts, and again
   whenever a file on CIRCUITPY is saved.
5. **Watch the output.** Messages from `print()` and any error messages appear
   on the Pico's serial connection. You can see them in
   [Mu](https://codewith.mu/) or [Thonny](https://thonny.org/) (Serial / Shell
   button), or with the **Serial Monitor** extension in VS Code.

## What's in the library

### Triggers (`lib/trigger_object`)

Every trigger takes a name and a list of action groups. Two options are shared
by all triggers:

- `random_actions`: `True` plays a random group each time. `False` (the
  default) plays the groups in order.
- `allow_restart`: what happens if the trigger is activated while its actions
  are still playing. `True` stops them and starts the next group. `False`
  just stops them.

| Trigger | Create it with | Activates when |
|---|---|---|
| Push button | `ButtonTrigger(name, pin, action_groups)` | the button is pressed |
| Toggle switch | `ToggleTrigger(name, pin, action_groups, toggle_both=True)` | the switch is flipped (`toggle_both=False`: only one way). Plays the same actions both ways. |
| Toggle switch, different actions each way | `ToggleSwitch(name, pin, on_action_groups=..., off_action_groups=...)` | the switch is flipped on (connects the pin to GND) or off (disconnects it from GND). Each direction has its own action groups. |
| IR sensor | `IrTrigger(name, pin, action_groups)` | the sensor's output goes low |
| Ping (distance) sensor | `PingTrigger(name, trigger_pin, echo_pin, cutoff_distance, action_groups)` | something comes closer than `cutoff_distance` (cm) |
| RFID reader (RC522) | `RfidTrigger(name, spi, rst_pin, cs_pin, action_groups, tags=..., tag_action_groups=..., gain=33)` | a tag (card, key fob or sticker) is put on the reader, or a different tag replaces it. Leaving a tag there doesn't trigger it again; taking it off and putting it back does. Named kinds of tag can each have their own action groups. |
| 4-way joystick | `Joystick(name, up_pin, down_pin, left_pin, right_pin, up_action_groups=..., down_action_groups=..., left_action_groups=..., right_action_groups=...)` | it is pushed in a direction. Each direction has its own action groups. |

The joystick is four triggers in one: `joystick.up`, `joystick.down`,
`joystick.left` and `joystick.right`. Give the whole joystick to `Toy` (e.g.
`Toy([button_a, joystick])`) and it watches all four directions. You can also
use one direction wherever a trigger is expected, for example as an
instruction's target: `ACTIONS_A[0].set_data("target", joystick.up)`. See
`examples/peripherals/joystick_example.py`.

RFID readers share an SPI bus, like LED animations share a strip: create the
bus once with `busio.SPI(clock=..., MOSI=..., MISO=...)` and give it to each
reader. Each reader also has its own RST pin and CS pin (labelled SDA on the
reader board). Power the readers from 3.3V. `gain` is how sensitive the
reader is, in dB: 18, 23, 33, 38, 43 or 48. Raise it if tags aren't read
through the toy's case; lower it if a tag very close to the reader is missed.
The serial monitor shows each
tag's ID when it's read (`tag_id` holds the ID of the tag on the reader).

To play different action groups for different tags, name each kind of tag
and list its tag IDs in `tags`, then give each name its groups in
`tag_action_groups`. `action_groups` then plays for any other tag (and can
be left out). Like the joystick, each named tag is its own trigger,
`reader.dog`, and the reader itself is the trigger for other tags:

```python
reader = RfidTrigger("reader", spi=spi, rst_pin=RST_PIN, cs_pin=CS_PIN,
                     tags={"dog": ["92F88AEE"], "cat": ["81DFA7A4", "1A2B3C4D"]},
                     tag_action_groups={"dog": [bark], "cat": [meow, purr]},
                     action_groups=[who_is_that])     # any other tag
```

The reader driver is `lib/rc522.py`; it doesn't need any Adafruit bundle
libraries. See `examples/peripherals/rfid_example.py`.

`ToggleSwitch` works the same way, with two triggers: `switch.on` and
`switch.off`. Give the whole switch to `Toy`, because `switch.off` relies on
`switch.on` to read the pin. See `examples/peripherals/toggle_switch_example.py`.

### Actions (`lib/action_object`)

| Action | Create it with | What it does |
|---|---|---|
| Sound | `ActionSound(player, track_num, track_duration=5)` | plays one track on the MP3 player. It stops when the action group ends, or after `track_duration` seconds if that is given and shorter. |
| Sound sequence | `ActionSoundSequence(player, [list of tracks], [list of durations in seconds])` | plays several tracks in a row, each for the number of seconds given |
| LED animation | `ActionAnimation(animation)` | runs an Adafruit LED animation, then turns the LEDs off |
| Servo | `ActionServo(name, servo, start_angle=20, end_angle=160, period=3)` | swings a servo back and forth; `period` is the seconds for one full swing |
| Single LED | `ActionLED(pin)` | turns an LED on while the action plays |

### Action groups (`lib/action_object/action_group.py`)

`ActionGroup(seconds, action1, action2, ...)` plays the actions together for
that many seconds. Use `ActionGroup.INFINITE` instead of a number to play until
the trigger is activated again or another trigger interrupts.

### Running the toy (`lib/toy.py`)

- `Toy(triggers)`: the standard toy. Call `toy.run()` to start it.
- `InstructionGame(instruction_trigger, triggers, wrong_answer_group=None, streak_rewards=None)`: a
  game. The instruction trigger tells the user which trigger to activate (e.g.
  "Press the red button"). Each of the instruction trigger's action groups
  names its target with `group.set_data("target", trigger)`. A wrong answer
  plays `wrong_answer_group`, or repeats the instruction if there isn't one. See
  `examples/toys/simple_options_example.py`.
  - `streak_rewards` gives rewards for correct answers in a row. With
    `streak_rewards={3: action_well_done}`, every 3rd correct answer in a row
    plays `action_well_done` instead of the trigger's own actions. For more
    than one reward, give more numbers: `{3: action_well_done, 7: action_amazing}`.
    The count keeps going towards the next reward and starts again after the
    highest one. Only a wrong answer resets it. See
    `examples/toys/options_correct_incorrect_example.py`.

To add your own code to the main loop, call `toy.update()` in your own loop
instead of `toy.run()`:

```python
while True:
    toy.update()
    # ... your own code here ...
```

`examples/toys/custom_loop_example.py` shows the whole main loop written out
step by step.

### Creating the hardware: pins or objects?

- **Hardware that only one object uses** (a button, switch, IR sensor, ping
  sensor, single LED): pass the **pin**, like `board.GP16`. The trigger or
  action sets up the pin itself.
- **Hardware that several objects can share** (the MP3 player, an LED strip, a
  servo): **create the object yourself** and pass it in. That way, several
  actions can use the same device. For example, two `ActionServo` motions can
  share one servo, and several animations can share one LED strip.

## Wiring used by the examples

Each example sets its pins in a "Hardware settings" block at the top of the
file, like `PING1_TRIG_PIN = board.GP4`. If your toy is wired differently,
change the pins there.

| Peripheral | Pico pin(s) | Notes |
|---|---|---|
| Button A | GP2 | Button between the pin and GND. No resistor needed (the Pico's internal pull-up is used). |
| Button B | GP3 | as above |
| Button / toggle switch C | GP6 | as above |
| 4th button | GP7 | as above |
| IR sensor | GP13 | |
| Joystick (4 switches) | GP21 = up, GP20 = down, GP26 = left, GP28 = right | Each switch between its pin and GND (common wire to GND). Only used in `examples/peripherals/joystick_example.py`. |
| Ping sensor (HC-SR04) | GP4 = trig, GP5 = echo | The Pico's pins are 3.3V. Use a 3.3V-compatible sensor (e.g. HC-SR04P), or a voltage divider on the echo pin. |
| Servo | GP12 | Power the servo from 5V (VBUS), not 3.3V |
| NeoPixel (WS2812) strip | GP27 (GP20 in `options_correct_incorrect_example.py`) | |
| MP3 player (DY-SV5W) | GP8 → player RX, GP9 ← player TX | The code has been tested with the DY-SV17F and DY-SV5W mp3 players. Set the player's DIP switches to 1 = low, 2 = low, 3 = high |
| RFID reader (RC522) | GP18 = SCK, GP19 = MOSI, GP16 = MISO (shared by all readers); each reader's SDA (CS) and RST pins are set in `examples/peripherals/rfid_example.py` | Power the readers from 3.3V, not 5V |

The MP3 player's track numbers follow the order the files were saved to its SD
card. Naming the files `00001.mp3`, `00002.mp3`, … and copying them to the card
in that order keeps the numbers matched.

## Folder layout

| Folder | What's in it |
|---|---|
| `lib/` | The library. Copy it to the Pico. |
| `examples/toys/` | Complete toys that combine several triggers and actions |
| `examples/peripherals/` | Short examples that each use one peripheral on its own |
| `tests/hardware/` | Scripts that check a toy's wiring and peripherals |
| `tests/desktop/` | Runs a toy's code on your computer with fake hardware, to catch mistakes without a Pico |
| `hardware/pico_breakout/` | The KiCad design for the Pico breakout board, and which pin each connector uses. See its README. |
| `tools/` | Scripts you run on your computer, not on the Pico |
| `tools/toy_builder/` | The Toy Code Builder: a web page for making `code.py` from blocks. See its README. |
| `tools/mp3_tracks/` | A window for putting sound tracks on a DY MP3 player's card, named and in the right order. See its README. |

## Making your own kinds of actions and triggers

**A new action:** create a child class of `Action` and fill in these methods:

```python
from action_object import Action

class ActionMyThing(Action):
    def on_start(self):      # called once when the action starts (optional)
        ...
    def on_update(self):     # called over and over while it plays (required)
        return True          # return True if it did something
    def on_stop(self):       # called once when the action stops (optional)
        ...
    def uses_device(self):   # the shared device it controls, if any (optional)
        return self.player   #   e.g. the MP3 player; leave this out if it has none
```

`uses_device()` lets an action group catch a mistake: the actions in a group
play at the same time, so two actions that control the same device (two
animations on one LED strip, two sounds on the MP3 player, two motions on one
servo) can't be in the same group. If they are, the toy stops when it starts,
with a message naming the two actions.

**A new trigger:** create a child class of `TriggerObject` and fill in
`update()`, which reads the sensor every time through the loop, and
`is_triggered()`, which returns `True` when the trigger was just activated.
`lib/trigger_object/ping_trigger.py` is an example.

If the new trigger is connected to a single digital (on/off) pin, create a
child class of `DigitalPinTrigger` instead. It already sets up the pin and
reads it. By default it triggers when the pin goes low, so a sensor that works
that way needs no code at all (see `lib/trigger_object/ir_trigger.py`). To
trigger on something else, override `is_triggered()`, as
`lib/trigger_object/toggle_trigger.py` does.

## Updating toys written for version 1

Version 2 renamed some methods (for example, `start_action()` is now
`start()`, and `set_current_action()` is now `set_current_group()`). Old toy
code still works with version 2, but it prints a `NOTE:` for each old name it
uses. To update a toy's code, run this on your computer:

```
python tools/update_to_v2.py --dry-run code.py    # see what would change
python tools/update_to_v2.py code.py              # change it (keeps a code.py.v1.bak copy)
```

Version 1 of the library is still available from the `v1.0` tag on GitHub.
