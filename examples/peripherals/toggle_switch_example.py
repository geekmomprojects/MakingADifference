# Toggle switch example: different actions for each direction.
#
# Flipping the switch on lights the Pico's built-in LED for 3 seconds.
# Flipping it off lights it for 1 second.
# The serial monitor shows which way it was flipped, e.g. "Switch C on was triggered."
#
# Wiring: connect the switch between the pin below and GND.
#   "on"  = the switch connects the pin to GND
#   "off" = the switch disconnects the pin from GND
# If on and off are the wrong way round, swap the two lists of action groups
# (or turn the switch around).

import board

from action_object.action_led import ActionLED
from action_object.action_group import ActionGroup
from trigger_object.toggle_switch import ToggleSwitch
from toy import Toy

### --- Hardware settings. Change these to match how your toy is wired.
# board.GP15 means the pin labelled GP15 on the Pico (not the 15th physical pin)
TOGGLE_C_PIN = board.GP15   # Toggle switch C
LED_PIN      = board.LED    # The Pico's built-in LED


### --- Create the action (both directions share the same LED)
led_action = ActionLED(LED_PIN)

### --- Create the switch. Each direction has its own list of action groups.
switch_c = ToggleSwitch("Switch C", TOGGLE_C_PIN,
                        on_action_groups  = [ActionGroup(3, led_action)],
                        off_action_groups = [ActionGroup(1, led_action)])

# Run the toy. Giving Toy the switch makes it watch both directions.
toy = Toy([switch_c])
toy.run()
