# Tests a 4-way joystick (four momentary switches), on its own.
#
# Wiring: connect each direction's switch between its pin below and GND.
# (The joystick's common wire goes to GND.)
#
# What you should see: a message every time a direction is pushed or let go,
#   up pushed   (board.GP21)
#   up released (board.GP21)
# Push each direction in turn.
#   - If the wrong direction is printed, the joystick is mounted rotated, or
#     the wires are on different pins. Swap the pins below until each
#     direction prints correctly, then use the same pins in your toy's code.
#   - If nothing prints for a direction, check that switch's wire and the GND wire.

import time
import board
import digitalio

PINS = {
    "up":    board.GP21,
    "down":  board.GP20,
    "left":  board.GP26,
    "right": board.GP28,
}

# Set up each pin as an input with the Pico's internal pull-up resistor:
# it reads True normally, and False while its switch is pushed (connected to GND)
switches = {}
for direction, pin in PINS.items():
    switch = digitalio.DigitalInOut(pin)
    switch.direction = digitalio.Direction.INPUT
    switch.pull = digitalio.Pull.UP
    switches[direction] = switch

was_pushed = {direction: False for direction in PINS}

print("Testing joystick - push each direction")

while True:
    for direction, switch in switches.items():
        pushed = not switch.value
        if pushed != was_pushed[direction]:
            state = "pushed  " if pushed else "released"
            print(direction, state, "(" + str(PINS[direction]) + ")")
            was_pushed[direction] = pushed
    time.sleep(0.02)        # check 50 times a second (also smooths out switch bounce)
