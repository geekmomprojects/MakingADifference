from trigger_object.digital_pin_trigger import DigitalPinTrigger

# A 4-way joystick made of four momentary switches: up, down, left and right.
# Each switch is connected between its own Pico pin and GND, like a push button.
#
# Each direction is its own trigger with its own list of action groups, so the
# toy can respond differently to each direction:
#
#     joystick = Joystick("Joystick", UP_PIN, DOWN_PIN, LEFT_PIN, RIGHT_PIN,
#                         up_action_groups    = ACTIONS_UP,
#                         down_action_groups  = ACTIONS_DOWN,
#                         left_action_groups  = ACTIONS_LEFT,
#                         right_action_groups = ACTIONS_RIGHT)
#
#     toy = Toy([button_a, joystick])     # the toy watches all four directions
#
# Each direction can also be used on its own, like any other trigger:
#     joystick.up, joystick.down, joystick.left, joystick.right
# For example, as the target of an instruction:
#     ACTIONS_A[0].set_data("target", joystick.up)
#
# A direction with no action groups is left out (for example, joystick.left is
# None if left_action_groups isn't given). Its pin isn't used.
class Joystick:

    def __init__(self, name, up_pin, down_pin, left_pin, right_pin,
                 up_action_groups=None, down_action_groups=None,
                 left_action_groups=None, right_action_groups=None,
                 random_actions=False, allow_restart=True):
        self.name  = name
        self.up    = self.make_direction(name + " up",    up_pin,    up_action_groups,    random_actions, allow_restart)
        self.down  = self.make_direction(name + " down",  down_pin,  down_action_groups,  random_actions, allow_restart)
        self.left  = self.make_direction(name + " left",  left_pin,  left_action_groups,  random_actions, allow_restart)
        self.right = self.make_direction(name + " right", right_pin, right_action_groups, random_actions, allow_restart)

        # The directions that are in use. Toy and InstructionGame watch all of these.
        self.triggers = []
        for direction in [self.up, self.down, self.left, self.right]:
            if direction is not None:
                self.triggers.append(direction)

    def make_direction(self, name, pin, action_groups, random_actions, allow_restart):
        if action_groups is None:
            return None
        return DigitalPinTrigger(name, pin, action_groups, random_actions=random_actions, allow_restart=allow_restart)
