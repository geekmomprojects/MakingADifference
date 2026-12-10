from trigger_object import TriggerObject

import time
from rc522 import RC522


# Trigger object is an RC522 RFID reader. It triggers when a tag (card, key
# fob or sticker) is put on the reader, or when a different tag replaces it.
# Leaving a tag on the reader doesn't trigger it again; taking it off and
# putting it back does.
#
# Several readers can share one SPI bus: make the bus once in code.py and give
# it to each reader. The readers can share one RST pin too. Each reader has its
# own CS pin (labelled SDA on the reader board).
#
#     spi      = busio.SPI(clock=board.GP18, MOSI=board.GP19, MISO=board.GP16)
#     reader_1 = RfidTrigger("reader_1", spi=spi, rst_pin=board.GP14, cs_pin=board.GP10, action_groups=[...])
#     reader_2 = RfidTrigger("reader_2", spi=spi, rst_pin=board.GP14, cs_pin=board.GP11, action_groups=[...])
#
# The same groups play for any tag. To play different groups for different
# tags, give each kind of tag a name and a list of tag IDs, and give each name
# its own action groups. action_groups then plays for any other tag:
#
#     reader = RfidTrigger("reader", spi=spi, rst_pin=RST_PIN, cs_pin=CS_PIN,
#                          tags={"dog": ["92F88AEE"],
#                                "cat": ["81DFA7A4", "1A2B3C4D"]},
#                          tag_action_groups={"dog": [bark], "cat": [meow, purr]},
#                          action_groups=[who_is_that])
#
# Each named tag is its own trigger, like a joystick's directions: reader.dog
# and reader.cat. The reader itself is the trigger for any other tag. For
# example, as the target of an instruction:
#     ask_for_dog.set_data("target", reader.dog)
#
# To find a tag's ID, put it on the reader: the serial monitor shows
# "reader read tag 92F88AEE".
#
# tag_id is the ID of the tag on the reader now (like "92F88AEE"), or None.
class RfidTrigger(TriggerObject):
    CHECK_SECONDS = 0.1     # How often the reader is checked for a tag
    MISSES_TO_REMOVE = 3    # The tag counts as taken off after this many checks in a row without it.
                            # (A tag on the reader sometimes doesn't answer one check.)

    # action_groups:     the groups for any tag that isn't in one of the tags lists
    #                    (with no tags lists, that's every tag). Can be left out
    #                    if every tag the toy uses is in a list.
    # tags:              {name: [tag IDs]} - names for kinds of tag. A name can have several tag IDs.
    # tag_action_groups: {name: [action groups]} - the groups each named kind of tag plays
    # gain: how sensitive the reader is, in dB: 18, 23, 33, 38, 43 or 48.
    # Raise it if tags aren't read through the toy's case; lower it if a tag
    # very close to the reader is missed. (See lib/rc522.py.)
    def __init__(self, name, spi, rst_pin, cs_pin, action_groups=None, tags=None, tag_action_groups=None,
                 gain=RC522.DEFAULT_GAIN, random_actions=False, allow_restart=True):
        self.reader         = RC522(spi, rst_pin, cs_pin, gain=gain)
        self.tag_id         = None
        self.misses         = 0
        self.new_tag        = False     # True when a tag was just put on the reader, until a trigger takes it
        self.last_check     = 0
        if not self.reader.is_connected():
            print(name, "RFID reader isn't answering. Check its wiring: SCK, MOSI, MISO, RST, SDA (CS), 3.3V and GND.")
        super().__init__(name, action_groups or [], random_actions=random_actions, allow_restart=allow_restart)

        # One trigger for each named kind of tag
        tags = tags or {}
        tag_action_groups = tag_action_groups or {}
        for tag_name in tag_action_groups:
            if tag_name not in tags:
                raise ValueError(name + ": tag_action_groups has \"" + tag_name + "\", but tags doesn't. Add its tag IDs to tags.")
        self.tag_triggers = []
        self.tag_names    = {}          # tag ID -> name
        for tag_name, tag_ids in tags.items():
            if tag_name not in tag_action_groups:
                raise ValueError(name + ": the tag \"" + tag_name + "\" has no action groups. Add them to tag_action_groups.")
            if hasattr(self, tag_name):
                raise ValueError(name + ": a tag can't be called \"" + tag_name + "\". Choose another name.")
            if isinstance(tag_ids, str):
                tag_ids = [tag_ids]
            ids = [RfidTrigger.clean_id(tag_id) for tag_id in tag_ids]
            for tag_id in ids:
                if tag_id in self.tag_names:
                    raise ValueError(name + ": the tag ID " + tag_id + " is in two lists: " + self.tag_names[tag_id] + " and " + tag_name + ".")
                self.tag_names[tag_id] = tag_name
            trigger = RfidTagTrigger(name + " " + tag_name, self, ids, tag_action_groups[tag_name],
                                     random_actions=random_actions, allow_restart=allow_restart)
            setattr(self, tag_name, trigger)
            self.tag_triggers.append(trigger)

        # The triggers Toy and InstructionGame watch: the named tags, and the
        # reader itself if it has groups for other tags
        self.triggers = list(self.tag_triggers)
        if len(self.action_groups) > 0:
            self.triggers.append(self)

    # Tag IDs as the reader shows them: upper case, no spaces or colons
    @staticmethod
    def clean_id(tag_id):
        return str(tag_id).upper().replace(" ", "").replace(":", "")

    # Check the reader for a tag. Called every time through the main loop (by
    # each named tag's trigger too: the reader is only checked every CHECK_SECONDS).
    def update(self):
        now = time.monotonic()
        if now - self.last_check < RfidTrigger.CHECK_SECONDS:
            return
        self.last_check = now

        tag_id = self.reader.read_tag_id()
        if tag_id is None:
            if self.tag_id is not None:
                self.misses += 1
                if self.misses >= RfidTrigger.MISSES_TO_REMOVE:
                    self.tag_id = None
            return
        self.misses = 0
        if tag_id != self.tag_id:
            self.tag_id = tag_id
            self.new_tag = True
            if tag_id in self.tag_names:
                print(self.name, "read tag", tag_id, "(" + self.tag_names[tag_id] + ")")
            elif len(self.tag_triggers) > 0 and len(self.action_groups) == 0:
                print(self.name, "read tag", tag_id, "(not in any tags list, so nothing plays)")
            else:
                print(self.name, "read tag", tag_id)

    # True (once) if a tag was just put on the reader, and it isn't one of the named tags
    def is_triggered(self):
        if self.new_tag and self.tag_id not in self.tag_names:
            self.new_tag = False
            return True
        return False


# One named kind of tag on an RfidTrigger: triggers when one of its tag IDs is
# put on the reader. Made by RfidTrigger: use it as reader.<tag name>.
class RfidTagTrigger(TriggerObject):
    def __init__(self, name, reader, tag_ids, action_groups, random_actions=False, allow_restart=True):
        self.reader  = reader
        self.tag_ids = tag_ids
        super().__init__(name, action_groups, random_actions=random_actions, allow_restart=allow_restart)

    def update(self):
        self.reader.update()

    def is_triggered(self):
        if self.reader.new_tag and self.reader.tag_id in self.tag_ids:
            self.reader.new_tag = False
            return True
        return False
