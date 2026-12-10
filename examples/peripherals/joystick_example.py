# Joystick example: each direction does something different.
#
# Pushing the joystick lights the Pico's built-in LED for a different number
# of seconds in each direction: up = 1, right = 2, down = 3, left = 4.
# The serial monitor shows which direction was pushed, e.g. "Joystick up was triggered."
#
# Wiring: the joystick has four switches, one per direction. Connect each
# switch between its pin below and GND. (The joystick's common wire goes to GND.)
#
# If a direction triggers the wrong response, the joystick may be mounted
# rotated - use tests/hardware/test_joystick.py to check which pin is which.

import board

from action_object.action_led import ActionLED
from action_object.action_group import ActionGroup
from trigger_object.joystick import Joystick
from toy import Toy

### --- Hardware settings. Change these to match how your toy is wired.
# board.GP21 means the pin labelled GP21 on the Pico (not the 21st physical pin)
JOYSTICK_UP_PIN    = board.GP21   # Joystick up switch
JOYSTICK_DOWN_PIN  = board.GP20   # Joystick down switch
JOYSTICK_LEFT_PIN  = board.GP26   # Joystick left switch
JOYSTICK_RIGHT_PIN = board.GP28   # Joystick right switch
LED_PIN            = board.LED    # The Pico's built-in LED


### --- Create the action (all four directions share the same LED)
led_action = ActionLED(LED_PIN)

### --- Create the joystick. Each direction has its own list of action groups.
joystick = Joystick("Joystick", JOYSTICK_UP_PIN, JOYSTICK_DOWN_PIN, JOYSTICK_LEFT_PIN, JOYSTICK_RIGHT_PIN,
                    up_action_groups    = [ActionGroup(1, led_action)],
                    right_action_groups = [ActionGroup(2, led_action)],
                    down_action_groups  = [ActionGroup(3, led_action)],
                    left_action_groups  = [ActionGroup(4, led_action)])

# Run the toy. Giving Toy the joystick makes it watch all four directions.
toy = Toy([joystick])
toy.run()
