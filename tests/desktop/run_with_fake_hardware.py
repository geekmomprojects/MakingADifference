# Runs a toy's code on a desktop computer, with fake hardware, to catch
# mistakes (a misspelled method, a wrong argument) without a Pico.
#
# The fake hardware presses buttons and flips switches at random, and the
# clock runs fast so action groups finish quickly. It prints one line,
# starting with OK, if the code ran without errors.
#
# Usage (from the repository folder):
#     python tests/desktop/run_with_fake_hardware.py lib examples/toys/general_example.py
#     python tests/desktop/run_with_fake_hardware.py lib my_code.py [loops] [seed]
#
# loops: how many times to go round the main loop (default 3000)
# seed:  change it to get a different pattern of random presses (default 1)

import contextlib
import io
import random
import sys
import time as real_time
import types

lib_dir, example = sys.argv[1], sys.argv[2]
loops = int(sys.argv[3]) if len(sys.argv) > 3 else 3000
rng = random.Random(int(sys.argv[4]) if len(sys.argv) > 4 else 1)
sys.path.insert(0, lib_dir)

# Fake clock: advances a little on every call, so durations elapse quickly
clock = [1000.0]
def monotonic():
    clock[0] += 0.01
    return clock[0]
real_time.monotonic = monotonic
real_time.sleep = lambda s: None

def module(name, **attrs):
    m = types.ModuleType(name)
    m.__dict__.update(attrs)
    sys.modules[name] = m
    return m

class Anything:
    def __init__(self, *a, **k): pass
    def __getattr__(self, n): return Anything()
    def __call__(self, *a, **k): return Anything()
    def __str__(self): return "board.GPx"

# --- CircuitPython built-in modules
module("board", **{f"GP{i}": f"board.GP{i}" for i in range(30)}, TX="TX", RX="RX", LED="board.LED")
class UART:
    def __init__(self, tx, rx, *, baudrate=9600, **k): pass
    def write(self, b): pass
    def read(self, n=1): return None
    in_waiting = 0
class SPI:
    def __init__(self, clock, MOSI=None, MISO=None, half_duplex=False): pass
module("busio", UART=UART, SPI=SPI)
module("pwmio", PWMOut=Anything)
module("digitalio", DigitalInOut=Anything, Direction=Anything(), Pull=Anything())

# --- Adafruit libraries (fakes with the same arguments as the real ones)
class Debouncer:
    def __init__(self, io_or_predicate, interval=0.010):
        self.fell = self.rose = False
    def update(self):
        self.fell = rng.random() < 0.01
        self.rose = rng.random() < 0.01
module("adafruit_debouncer", Debouncer=Debouncer)
module("adafruit_hcsr04", HCSR04=lambda *, trigger_pin, echo_pin, timeout=0.1: types.SimpleNamespace(distance=50))
# This repository's RC522 RFID reader driver (lib/rc522.py) talks to the chip
# over SPI; the fake skips that and puts tags on the reader at random.
class RC522:
    DEFAULT_GAIN = 33
    def __init__(self, spi, rst, cs, gain=DEFAULT_GAIN, baudrate=100000):
        if gain not in (18, 23, 33, 38, 43, 48):
            raise ValueError("RFID reader gain must be one of 18, 23, 33, 38, 43 or 48 (dB), not " + str(gain))
        self.tag = None
    def set_gain(self, gain): pass
    def version(self): return 0x92
    def is_connected(self): return True
    def deinit(self): pass
    def read_tag_id(self):
        if rng.random() < 0.02:
            self.tag = rng.choice([None, "1A2B3C4D", "DEADBEEF", "92F88AEE", "81DFA7A4"])
        return self.tag
module("rc522", RC522=RC522)
module("adafruit_motor")
module("adafruit_motor.servo", Servo=lambda pwm_out, **k: types.SimpleNamespace(angle=0))
sys.modules["adafruit_motor"].servo = sys.modules["adafruit_motor.servo"]

class NeoPixel:
    def __init__(self, pin, n, *, bpp=3, brightness=1.0, auto_write=True, pixel_order=None): pass
    def fill(self, color): pass
    def show(self): pass
module("neopixel", NeoPixel=NeoPixel, GRB="GRB", RGB="RGB")

class Animation:
    def __init__(self, pixel_object, speed=0, color=(0, 0, 0), name=None):
        self.pixel_object = pixel_object
    def animate(self): return True
    def reset(self): pass
class Solid(Animation):
    def __init__(self, pixel_object, color, name=None): super().__init__(pixel_object)
class Blink(Animation):
    def __init__(self, pixel_object, speed, color, background_color=(0, 0, 0), name=None): super().__init__(pixel_object)
class Chase(Animation):
    def __init__(self, pixel_object, speed, color, size=2, spacing=3, reverse=False, name=None): super().__init__(pixel_object)
class Comet(Animation):
    def __init__(self, pixel_object, speed, color, background_color=(0, 0, 0), tail_length=0,
                 reverse=False, bounce=False, name=None, ring=False): super().__init__(pixel_object)
class Pulse(Animation):
    def __init__(self, pixel_object, speed, color, period=5, breath=0, min_intensity=0,
                 max_intensity=1, name=None): super().__init__(pixel_object)
class Rainbow(Animation):
    def __init__(self, pixel_object, speed, period=5, step=1, name=None, precompute_rainbow=True): super().__init__(pixel_object)
class ColorCycle(Animation):
    def __init__(self, pixel_object, speed, colors=((255, 0, 0),), name=None, start_color=0): super().__init__(pixel_object)
class RainbowChase(Animation):
    def __init__(self, pixel_object, speed, size=2, spacing=3, reverse=False, name=None, step=8): super().__init__(pixel_object)
class RainbowComet(Animation):
    def __init__(self, pixel_object, speed, tail_length=10, reverse=False, bounce=False, colorwheel_offset=0,
                 step=0, name=None, ring=False): super().__init__(pixel_object)
class RainbowSparkle(Animation):
    def __init__(self, pixel_object, speed, period=5, num_sparkles=None, step=1, name=None,
                 background_brightness=0.2, precompute_rainbow=True): super().__init__(pixel_object)
class Sparkle(Animation):
    def __init__(self, pixel_object, speed, color, num_sparkles=1, name=None, mask=None): super().__init__(pixel_object)
class SparklePulse(Animation):
    def __init__(self, pixel_object, speed, color, period=5, breath=0, max_intensity=1, min_intensity=0,
                 name=None): super().__init__(pixel_object)
class Pacman(Animation):
    def __init__(self, pixel_object, speed, color=(255, 255, 255), name=None): super().__init__(pixel_object)
class MulticolorComet(Animation):
    def __init__(self, pixel_object, speed, colors, *, tail_length=0, reverse=False, bounce=False, name=None,
                 ring=False, off_pixels=True): super().__init__(pixel_object)
class CustomColorChase(Animation):
    def __init__(self, pixel_object, speed, size=2, spacing=3, reverse=False, name=None, colors=((255, 0, 0),)): super().__init__(pixel_object)
class PixelSubset:
    def __init__(self, pixel_object, start, end):
        self.n = end - start
    def fill(self, color): pass
    def show(self): pass
module("adafruit_led_animation")
module("adafruit_led_animation.animation", Animation=Animation)
module("adafruit_led_animation.helper", PixelSubset=PixelSubset)
module("adafruit_led_animation.color", RED=(255, 0, 0), YELLOW=(255, 150, 0), ORANGE=(255, 40, 0), GREEN=(0, 255, 0),
       TEAL=(0, 255, 120), CYAN=(0, 255, 255), BLUE=(0, 0, 255), PURPLE=(180, 0, 255), MAGENTA=(255, 0, 20),
       WHITE=(255, 255, 255), BLACK=(0, 0, 0), GOLD=(255, 222, 30), PINK=(242, 90, 255), AQUA=(50, 255, 255),
       JADE=(0, 255, 40), AMBER=(255, 100, 0), OLD_LACE=(253, 245, 230))
for cls in [Solid, Blink, Chase, Comet, Pulse, Rainbow, ColorCycle, RainbowChase, RainbowComet, RainbowSparkle,
            Sparkle, SparklePulse, Pacman, MulticolorComet, CustomColorChase]:
    file = {"MulticolorComet": "multicolor_comet"}.get(cls.__name__, cls.__name__.lower())
    module("adafruit_led_animation.animation." + file, **{cls.__name__: cls})

# --- Run the code, with the main loop limited to `loops` passes
src = open(example, encoding="utf-8").read()
if "while True:" in src:
    src = src.replace("while True:", f"for _loop in range({loops}):")
import toy as toy_module
def bounded_run(self):
    for _ in range(loops):
        self.update()
toy_module.Toy.run = bounded_run

out = io.StringIO()
with contextlib.redirect_stdout(out):
    exec(compile(src, example, "exec"), {"__name__": "__main__"})
text = out.getvalue()
notes = sorted(set(l for l in text.splitlines() if l.startswith("NOTE:")))
print("OK", example, "| triggers:", text.count("was triggered"), "| action starts:", text.count("starting action"))
for n in notes:
    print("   ", n)
