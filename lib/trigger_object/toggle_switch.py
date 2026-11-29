from trigger_object import TriggerObject
from trigger_object.digital_pin_trigger import DigitalPinTrigger

# A toggle switch that plays different actions depending on which way it is flipped.
# The switch is connected between a Pico pin and GND:
#   "on"  - flipped so it connects the pin to GND (the pin goes low)
#   "off" - flipped so it disconnects the pin from GND (the pin goes high)
#
# Like the Joystick, it is two triggers in one, each with its own list of action groups:
#
#     switch_c = ToggleSwitch("Switch C", TOGGLE_C_PIN,
#                             on_action_groups  = ACTIONS_ON,
#                             off_action_groups = ACTIONS_OFF)
#
#     toy = Toy([button_a, switch_c])     # the toy watches both directions
#
# Each direction can also be used on its own, like any other trigger:
#     switch_c.on, switch_c.off
# For example, as the target of an instruction:
#     ACTIONS_A[0].set_data("target", switch_c.on)
#
# Flipping the switch while the other direction's actions are playing stops
# them and starts the new direction's actions.
#
# (To play the same actions whichever way the switch is flipped, use ToggleTrigger.)
class ToggleSwitch:

    def __init__(self, name, pin, on_action_groups, off_action_groups, random_actions=False):
        self.name = name
        # The "on" trigger reads the pin for both directions
        self.on   = SwitchOnTrigger(name + " on", pin, on_action_groups, random_actions=random_actions)
        # The "off" trigger uses the "on" trigger's reading of the same pin
        self.off  = SwitchOffTrigger(name + " off", self.on, off_action_groups, random_actions=random_actions)

        # Toy and InstructionGame watch all of these.
        # (The "on" trigger must be updated for the "off" trigger to work, so use both.)
        self.triggers = [self.on, self.off]


# The "on" direction of a ToggleSwitch. It reads the switch's pin.
class SwitchOnTrigger(DigitalPinTrigger):

    # True if the pin just went low (connected to GND)
    def is_triggered(self):
        return self.switch.fell


# The "off" direction of a ToggleSwitch. It doesn't read the pin itself: the
# switch's "on" trigger reads the pin, and this trigger checks that reading.
class SwitchOffTrigger(TriggerObject):

    def __init__(self, name, on_trigger, action_groups, random_actions=False):
        self.on_trigger = on_trigger
        super().__init__(name, action_groups, random_actions=random_actions)

    # Nothing to read here - the "on" trigger reads the pin for both directions
    def update(self):
        pass

    # True if the pin just went high (disconnected from GND)
    def is_triggered(self):
        return self.on_trigger.switch.rose
