"""Put pin labels (GND, VIN, GP5, ...) beside every JST-XH connector's pads,
on the top and bottom silkscreen.

Each label's text comes from the net on its pad, so run "Update PCB from
Schematic" (F8) first. The labels are added to the connector's footprint, so
they move and rotate with the connector when you place it. Run the script
again whenever you like: it replaces the labels it made before.

The first run also deletes the old hand-placed board labels next to each
connector (GND, VIN, VOUT, 3V3 and GPnn text). Other text is left alone.

Which side of the connector the labels go on:
  - the side its labels are on already (the old board labels on the first
    run, the script's own labels after that);
  - otherwise the side away from the connector's deeper wall.
To move a connector's labels to the other side, add its reference to
FLIP_SIDE below and run the script again.

How to run it in KiCad (PCB Editor):
  1. Save the board first (the Scripting Console's changes can't be undone
     with Ctrl+Z).
  2. Tools > Scripting Console, then paste this line and press Enter:
       exec(open(r"D:\\debra\\Dropbox\\Reyce\\MakingADifference\\hardware\\xh_pin_labels.py").read())
  3. It prints what it did. Check the board, then save.

From a command prompt (on a board that isn't open in KiCad):
  "C:\\Program Files\\KiCad\\10.0\\bin\\python.exe" xh_pin_labels.py board.kicad_pcb [out.kicad_pcb]
"""
import math
import re
import sys

import pcbnew

# ---- settings -------------------------------------------------------------
FONT_NAME = "Arial Narrow"
TEXT_SIZE = 1.2            # mm
TEXT_THICKNESS = 0.15      # mm (used if the font is KiCad's own font)
FRONT_GAP = 0.45           # mm between the connector's silkscreen outline and a top label
BACK_GAP = 1.6             # mm between a pad's centre and a bottom label
FLIP_SIDE = []             # e.g. ["J4_2"] puts J4_2's labels on the other side

# Net name -> label text. Anything not listed uses the net name without "/".
NAME_FOR_NET = {
    "+3.3V": "3V3",
    "+3V3": "3V3",
}
UNNAMED_NET_LABEL = "VOUT"  # unnamed nets, like the pin from a voltage jumper

OLD_LABEL = re.compile(r"^(GND|VIN|VSEL|VOUT|3V3|VCC|GP\d+)$")
OLD_LABEL_REACH = 7.0       # mm: old labels this close to a connector pad can be removed
OTHER_LABEL_REACH = 3.0     # mm: labels this close to a pin with the same name (a Pico socket
                            # pin, a jumper pin) belong to that pin and are kept


def is_xh(fp):
    return "JST_XH" in fp.GetFPIDAsString()


def label_for(pad):
    net = pad.GetNetname()
    if not net:
        return None
    if net in NAME_FOR_NET:
        return NAME_FOR_NET[net]
    if net.startswith("Net-(") or net.startswith("unconnected-"):
        return UNNAMED_NET_LABEL
    return net.lstrip("/").split("/")[-1]


def vec(p):
    return (pcbnew.ToMM(p.x), pcbnew.ToMM(p.y))


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1]


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1])


def silk_layers(board):
    return board.GetLayerID("F.Silkscreen"), board.GetLayerID("B.Silkscreen")


def own_labels(fp, layers):
    """Labels this script made: plain texts (not fields) on a silkscreen layer."""
    return [t for t in fp.GraphicalItems()
            if isinstance(t, pcbnew.PCB_TEXT) and not isinstance(t, pcbnew.PCB_FIELD)
            and t.GetLayer() in layers]


def row_geometry(fp):
    """Pad row centre, the unit vector across the row (n), and the pads."""
    pads = [p for p in fp.Pads() if p.GetNumber()]
    pts = [vec(p.GetPosition()) for p in pads]
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    a, b = pts[0], pts[-1]
    along = sub(b, a)
    length = math.hypot(*along) or 1.0
    along = (along[0] / length, along[1] / length)
    n = (-along[1], along[0])
    # Make n point to the side away from the deeper wall by default.
    box = fp.GetBoundingBox(False)
    corners = [(pcbnew.ToMM(box.GetLeft()), pcbnew.ToMM(box.GetTop())),
               (pcbnew.ToMM(box.GetRight()), pcbnew.ToMM(box.GetBottom()))]
    mid = ((corners[0][0] + corners[1][0]) / 2, (corners[0][1] + corners[1][1]) / 2)
    if dot(sub(mid, (cx, cy)), n) > 0:
        n = (-n[0], -n[1])
    return (cx, cy), n, pads


def silk_extent(fp, centre, n, front):
    """How far the connector's top silkscreen outline reaches along n."""
    reach = 0.0
    for item in fp.GraphicalItems():
        if item.GetLayer() != front or isinstance(item, pcbnew.PCB_TEXT):
            continue
        box = item.GetBoundingBox()
        for x in (box.GetLeft(), box.GetRight()):
            for y in (box.GetTop(), box.GetBottom()):
                reach = max(reach, dot(sub(vec(pcbnew.VECTOR2I(x, y)), centre), n))
    return reach


def board_label_texts(board, layers):
    return [t for t in board.GetDrawings()
            if isinstance(t, pcbnew.PCB_TEXT) and t.GetLayer() in layers
            and OLD_LABEL.match(t.GetText().strip())]


def make_label(board, fp, text, layer, back, angle, font):
    t = pcbnew.PCB_TEXT(fp)
    t.SetLayer(layer)
    t.SetText(text)
    if font is not None:
        t.SetFont(font)
    t.SetTextSize(pcbnew.VECTOR2I(pcbnew.FromMM(TEXT_SIZE), pcbnew.FromMM(TEXT_SIZE)))
    t.SetTextThickness(pcbnew.FromMM(TEXT_THICKNESS))
    t.SetHorizJustify(pcbnew.GR_TEXT_H_ALIGN_CENTER)
    t.SetVertJustify(pcbnew.GR_TEXT_V_ALIGN_CENTER)
    t.SetMirrored(back)
    t.SetKeepUpright(True)
    t.SetTextAngleDegrees(angle)
    return t


def run(board, log=print):
    front, back = silk_layers(board)
    layers = (front, back)
    font = None
    try:
        font = pcbnew.FONT.GetFont(FONT_NAME, False, False)
    except Exception:
        font = None

    xh = sorted([f for f in board.GetFootprints() if is_xh(f)], key=lambda f: f.GetReference())

    # Give each old board label to the nearest pad that could carry that name:
    # any JST-XH pad (its old label may name the pin it had before), or another
    # through-hole pad whose own net has that name (a Pico socket pin, a
    # jumper pin). Distance is measured to the label's outline.
    pads_any = []
    for f in board.GetFootprints():
        if f.GetReference() == "U1":
            continue
        for p in f.Pads():
            if p.GetAttribute() == pcbnew.PAD_ATTRIB_PTH:
                name = label_for(p)
                net = p.GetNetname()
                if not is_xh(f) and (net.startswith("Net-(") or net.startswith("unconnected-")):
                    name = None   # an unnamed net doesn't claim a label
                pads_any.append((f.GetReference(), is_xh(f), name, vec(p.GetPosition())))

    def box_distance(t, q):
        box = t.GetBoundingBox()
        l, r = pcbnew.ToMM(box.GetLeft()), pcbnew.ToMM(box.GetRight())
        tp, bt = pcbnew.ToMM(box.GetTop()), pcbnew.ToMM(box.GetBottom())
        dx = max(l - q[0], 0, q[0] - r)
        dy = max(tp - q[1], 0, q[1] - bt)
        return math.hypot(dx, dy)

    owner = {}
    unclaimed = []
    for t in board_label_texts(board, layers):
        text = t.GetText().strip()
        best = None
        for ref, xh_pad, name, q in pads_any:
            d = box_distance(t, q)
            # Another part's label sits right beside its own pin.
            if not xh_pad and (name != text or d > OTHER_LABEL_REACH):
                continue
            if best is None or d < best[0]:
                best = (d, ref, xh_pad)
        if best and best[2] and best[0] <= OLD_LABEL_REACH:
            owner.setdefault(best[1], []).append(t)
        elif best is None or best[2]:
            unclaimed.append(t)

    total_added = 0
    for fp in xh:
        ref = fp.GetReference()
        centre, n, pads = row_geometry(fp)
        mine = own_labels(fp, layers)
        belongs = owner.get(ref, [])

        # Pick the side.
        side_from = [vec(t.GetPosition()) for t in (mine or belongs)]
        if side_from:
            s = sum(dot(sub(q, centre), n) for q in side_from)
            if s < 0:
                n = (-n[0], -n[1])
        if ref in FLIP_SIDE:
            n = (-n[0], -n[1])

        # Remove the script's earlier labels and the old board labels.
        for t in mine:
            fp.Remove(t)
        for t in belongs:
            board.Remove(t)

        # Text runs across the row (along n), kept upright.
        ang = math.degrees(math.atan2(-n[1], n[0])) % 180  # KiCad angles are counter-clockwise
        front_angle = 0 if ang < 45 or ang > 135 else 270
        back_angle = 0 if front_angle == 0 else 90
        gap_front = silk_extent(fp, centre, n, front) + FRONT_GAP
        names = []
        for pad in sorted(pads, key=lambda p: int(p.GetNumber()) if p.GetNumber().isdigit() else 0):
            text = label_for(pad)
            if not text:
                continue
            names.append(text)
            pc = vec(pad.GetPosition())
            offset = dot(sub(pc, centre), n)   # 0 for a straight row
            for layer, is_back, gap, angle in ((front, False, gap_front, front_angle),
                                               (back, True, BACK_GAP, back_angle)):
                t = make_label(board, fp, text, layer, is_back, angle, font)
                fp.Add(t)
                box = t.GetBoundingBox()
                half = pcbnew.ToMM(box.GetWidth() if front_angle == 0 else box.GetHeight()) / 2
                d = gap - offset + half
                t.SetPosition(pcbnew.VECTOR2I(pcbnew.FromMM(pc[0] + n[0] * d),
                                              pcbnew.FromMM(pc[1] + n[1] * d)))
                total_added += 1
        log(f"{ref:6} {', '.join(names):34} removed {len(mine)} own + {len(belongs)} old labels")
    log(f"Added {total_added} labels on {len(xh)} JST-XH connectors.")

    # Pin-style board labels that weren't removed and aren't beside a pin of
    # the same name: probably left over, so list them to check.
    xh_pads = [(f.GetReference(), vec(p.GetPosition())) for f in xh for p in f.Pads()]
    for t in unclaimed:
        near = [(box_distance(t, q), ref) for ref, q in xh_pads]
        d, ref = min(near) if near else (99.0, "")
        if d <= OLD_LABEL_REACH:
            q = vec(t.GetPosition())
            log(f"Check: board text {t.GetText().strip()!r} on {t.GetLayerName()} at "
                f"({q[0]:.1f}, {q[1]:.1f}) is {d:.1f} mm from {ref}. Delete it if it's an old label.")

if len(getattr(sys, "argv", [])) > 1 and sys.argv[1].endswith(".kicad_pcb"):
    b = pcbnew.LoadBoard(sys.argv[1])
    run(b)
    out = sys.argv[2] if len(sys.argv) > 2 else sys.argv[1]
    b.Save(out)
    print("Saved", out)
else:
    run(pcbnew.GetBoard())
    pcbnew.Refresh()
