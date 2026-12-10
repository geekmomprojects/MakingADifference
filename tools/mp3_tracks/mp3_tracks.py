# Puts sound tracks on a DY MP3 player (DY-SV5W, DY-SV17F, DY-SV8F, ...).
#
# The player plays tracks named 00001.mp3, 00002.mp3, ... from the top folder
# of its SD card (DY-SV5W) or its own flash drive (DY-SV17F, DY-SV8F: plug its
# USB port into the computer and it shows up as a drive). The tracks must also
# be copied onto the card in that order: the player finds them in the order
# they were copied, not by name.
#
# This tool shows the tracks on the card, lets you add, remove and reorder
# them, and then writes them all back in order with the right names.
#
# Run it on your computer (Windows or Mac):
#
#     python tools/mp3_tracks/mp3_tracks.py         (Windows)
#     python3 tools/mp3_tracks/mp3_tracks.py        (Mac)
#
# Before it changes the card, it saves a copy of the card's tracks on the
# computer, in a folder called "MP3 track backups" in your home folder.
#
# It also writes track_list.txt on the card, listing each track's original
# file name, so the next time the card is opened the tracks still have their
# names (like 00003.mp3 = "bark.mp3").
#
# Only Python's standard library is used (tkinter for the window).

import os
import re
import shutil
import sys
import time
from pathlib import Path

LIST_FILE   = "track_list.txt"
TRACK_NAME  = re.compile(r"^(\d{5})\.mp3$", re.IGNORECASE)
BACKUP_ROOT = Path.home() / "MP3 track backups"
# Folders a card can have that the computer made itself: never deleted
SYSTEM_FOLDERS = {"System Volume Information", ".Spotlight-V100", ".fseventsd", ".Trashes"}


# ---------- Reading and writing the card (no window needed) ----------

class Track:
    def __init__(self, path, name):
        self.path = Path(path)  # where the sound is now: on the card or the computer
        self.name = name        # the name to show, like "bark.mp3"

    def on_card(self, card):
        return self.path.parent == Path(card)


def read_track_list(card):
    """{"00001.mp3": "hello.mp3", ...} from the card's track_list.txt"""
    names = {}
    try:
        with open(Path(card) / LIST_FILE, encoding="utf-8") as f:
            for line in f:
                parts = line.rstrip("\n").split("\t", 1)
                if len(parts) == 2 and TRACK_NAME.match(parts[0]):
                    names[parts[0].lower()] = parts[1]
    except OSError:
        pass
    return names


def read_card(card):
    """The card's tracks in order: the numbered ones (00001.mp3, ...) by number,
    then any other .mp3 files in its top folder, by name."""
    card = Path(card)
    names = read_track_list(card)
    numbered, others = [], []
    for p in card.iterdir():
        if not p.is_file() or p.name.startswith("._") or p.suffix.lower() != ".mp3":
            continue
        m = TRACK_NAME.match(p.name)
        if m:
            numbered.append((int(m.group(1)), Track(p, names.get(p.name.lower(), p.name))))
        else:
            others.append(Track(p, p.name))
    numbered.sort(key=lambda t: t[0])
    others.sort(key=lambda t: t.name.lower())
    return [t for _, t in numbered] + others


def card_problem(card):
    """Why this folder can't be a player's card, or None"""
    card = Path(card)
    if not card.is_dir():
        return str(card) + " isn't a folder."
    resolved, home = card.resolve(), Path.home().resolve()
    if resolved == home or resolved in home.parents:
        return str(card) + " is part of the computer, not a player's card. Choose the card's drive."
    return None


def looks_like_a_drive(card):
    """True for a drive (E: on Windows, /Volumes/NAME on a Mac)"""
    resolved = Path(card).resolve()
    return resolved == Path(resolved.anchor) or resolved.parent == Path("/Volumes")


def removed_tracks(card, tracks):
    """The card's tracks that aren't in the new list"""
    keep = {t.path for t in tracks}
    return [t for t in read_card(card) if t.path not in keep]


def things_to_empty(card):
    """Everything 'empty the card first' deletes: all but the system folders"""
    return [p for p in Path(card).iterdir() if p.name not in SYSTEM_FOLDERS]


def write_card(card, tracks, empty_first=False, backup_root=BACKUP_ROOT, report=print):
    """Write the tracks to the card in order, as 00001.mp3, 00002.mp3, ...
    First saves a copy of what will be deleted, and returns that folder."""
    card = Path(card)
    problem = card_problem(card)
    if problem:
        raise ValueError(problem)
    for t in tracks:
        if not t.path.is_file():
            raise ValueError("Can't find " + str(t.path) + ". Was it moved?")

    # 1. Save a copy of the card's tracks (or, if emptying it, everything on it)
    backup = Path(backup_root) / (card.name or card.anchor.strip(":\\/") or "card")
    backup = backup.with_name(backup.name + time.strftime(" %Y-%m-%d %H.%M.%S"))
    n = 1
    while backup.exists():
        n += 1
        backup = backup.with_name(backup.name.split(" (")[0] + f" ({n})")
    backup.mkdir(parents=True)
    old_tracks = read_card(card)
    to_delete = things_to_empty(card) if empty_first else [t.path for t in old_tracks] + \
        [p for p in card.iterdir() if p.name.startswith("._") or p.name == LIST_FILE]
    saved = {}                  # path on card -> its copy
    for p in to_delete:
        report("Saving a copy of " + p.name)
        if p.is_dir():
            shutil.copytree(p, backup / p.name)
        elif not p.name.startswith("._"):
            shutil.copyfile(p, backup / p.name)
            saved[p] = backup / p.name
    with open(backup / "tracks_before.txt", "w", encoding="utf-8") as f:
        for t in old_tracks:
            f.write(f"{t.path.name}\t{t.name}\n")

    # 2. Check there's room
    needed = sum(t.path.stat().st_size for t in tracks)
    freed  = sum(p.stat().st_size for p in to_delete if p.is_file())
    free   = shutil.disk_usage(card).free + freed
    if needed > free:
        raise ValueError(f"The tracks need {needed / 1e6:.1f} MB, but the card only has room for {free / 1e6:.1f} MB.")

    # 3. Delete the old tracks (the copies are used from now on)
    sources = [saved.get(t.path, t.path) for t in tracks]
    for p in to_delete:
        report("Deleting " + p.name)
        if p.is_dir():
            shutil.rmtree(p)
        else:
            p.unlink()

    # 4. Copy the tracks in order. copyfile copies only the sound, so a Mac
    # doesn't add its "._" files.
    for i, (t, source) in enumerate(zip(tracks, sources), 1):
        report(f"Writing {i:05d}.mp3  ({t.name})")
        shutil.copyfile(source, card / f"{i:05d}.mp3")
    with open(card / LIST_FILE, "w", encoding="utf-8") as f:
        for i, t in enumerate(tracks, 1):
            f.write(f"{i:05d}.mp3\t{t.name}\n")
    for p in card.iterdir():
        if p.name.startswith("._"):
            p.unlink()
    report(f"Done: {len(tracks)} tracks written. A copy of the old tracks is in {backup}")
    return backup


# ---------- The window ----------

def run_window():
    import tkinter as tk
    from tkinter import ttk, filedialog, messagebox

    root = tk.Tk()
    root.title("MP3 player tracks")
    root.geometry("760x520")
    state = {"card": None, "tracks": []}

    top = ttk.Frame(root, padding=8)
    top.pack(fill="x")
    ttk.Label(top, text="Player's card or drive:").pack(side="left")
    card_var = tk.StringVar()
    ttk.Entry(top, textvariable=card_var, state="readonly", width=50).pack(side="left", padx=6, fill="x", expand=True)

    middle = ttk.Frame(root, padding=(8, 0))
    middle.pack(fill="both", expand=True)
    tree = ttk.Treeview(middle, columns=("track", "name", "where"), show="headings", selectmode="extended")
    tree.heading("track", text="Track")
    tree.heading("name", text="Sound")
    tree.heading("where", text="Comes from")
    tree.column("track", width=90, stretch=False)
    tree.column("name", width=260)
    tree.column("where", width=300)
    scroll = ttk.Scrollbar(middle, orient="vertical", command=tree.yview)
    tree.configure(yscrollcommand=scroll.set)
    tree.pack(side="left", fill="both", expand=True)
    scroll.pack(side="left", fill="y")
    buttons = ttk.Frame(middle, padding=(8, 0))
    buttons.pack(side="left", fill="y")

    bottom = ttk.Frame(root, padding=8)
    bottom.pack(fill="x")
    empty_var = tk.BooleanVar(value=False)
    ttk.Checkbutton(bottom, variable=empty_var,
                    text="Empty the card first (deletes everything else on it too, after saving a copy)").pack(anchor="w")
    status = tk.StringVar(value="Choose the player's card or drive.")
    ttk.Label(bottom, textvariable=status, foreground="#555").pack(anchor="w", pady=(4, 0))

    def show(select=()):
        tree.delete(*tree.get_children())
        for i, t in enumerate(state["tracks"], 1):
            where = "the card" if state["card"] and t.on_card(state["card"]) else str(t.path.parent)
            tree.insert("", "end", iid=str(i - 1), values=(f"{i:05d}.mp3", t.name, where))
        for i in select:
            tree.selection_add(str(i))
        if select:
            tree.see(str(select[0]))

    def selected():
        return sorted(int(i) for i in tree.selection())

    def choose_card():
        folder = filedialog.askdirectory(title="Choose the player's card or drive")
        if not folder:
            return
        problem = card_problem(folder)
        if problem:
            messagebox.showerror("Not a player's card", problem)
            return
        if not looks_like_a_drive(folder) and not messagebox.askyesno(
                "Not a drive", folder + " is a folder, not a drive. A player's card or drive is usually a drive "
                "(like E: on Windows, or under /Volumes on a Mac).\n\nUse this folder anyway?"):
            return
        state["card"] = Path(folder)
        card_var.set(folder)
        state["tracks"] = read_card(folder)
        show()
        status.set(f"The card has {len(state['tracks'])} tracks. Nothing on it changes until you click \"Write tracks to the card\".")

    def add_tracks():
        files = filedialog.askopenfilenames(title="Add sound tracks", filetypes=[("MP3 files", "*.mp3 *.MP3")])
        if not files:
            return
        at = selected()[-1] + 1 if selected() else len(state["tracks"])
        new = [Track(f, Path(f).name) for f in sorted(files, key=lambda f: Path(f).name.lower())]
        state["tracks"][at:at] = new
        show(range(at, at + len(new)))

    def move(step):
        rows = selected()
        tracks = state["tracks"]
        if not rows or (step < 0 and rows[0] == 0) or (step > 0 and rows[-1] == len(tracks) - 1):
            return
        for i in (rows if step < 0 else reversed(rows)):
            tracks[i], tracks[i + step] = tracks[i + step], tracks[i]
        show([i + step for i in rows])

    def remove():
        rows = selected()
        for i in reversed(rows):
            del state["tracks"][i]
        show()
        if rows:
            status.set("Removed. (Nothing on the card changes until you click \"Write tracks to the card\".)")

    def write():
        card, tracks = state["card"], state["tracks"]
        if not card:
            messagebox.showinfo("No card", "First choose the player's card or drive.")
            return
        lines = [f"Write {len(tracks)} tracks to {card}, as 00001.mp3 to {len(tracks):05d}.mp3?"]
        gone = removed_tracks(card, tracks)
        if gone:
            lines.append("\nThese tracks will be taken off the card:\n  " + "\n  ".join(t.name for t in gone[:15]) +
                         ("\n  ..." if len(gone) > 15 else ""))
        if empty_var.get():
            others = [p.name for p in things_to_empty(card) if p not in {t.path for t in read_card(card)} and p.name != LIST_FILE]
            if others:
                lines.append("\nEmptying the card also deletes:\n  " + "\n  ".join(others[:15]) + ("\n  ..." if len(others) > 15 else ""))
        lines.append(f"\nA copy of what's deleted is saved first, in:\n  {BACKUP_ROOT}")
        if not messagebox.askokcancel("Write tracks to the card", "\n".join(lines), icon="warning" if gone or empty_var.get() else "question"):
            return
        root.config(cursor="watch")
        try:
            def report(text):
                status.set(text)
                root.update()
            write_card(card, tracks, empty_first=empty_var.get(), report=report)
            state["tracks"] = read_card(card)
            show()
        except Exception as e:
            messagebox.showerror("Couldn't write the tracks", str(e))
            status.set("Stopped: " + str(e))
        finally:
            root.config(cursor="")

    # Drag a track up or down the list to move it
    drag = {"row": None}
    def press(e):
        row = tree.identify_row(e.y)
        drag["row"] = int(row) if row else None
    def motion(e):
        row = tree.identify_row(e.y)
        if drag["row"] is None or not row or int(row) == drag["row"]:
            return
        tracks = state["tracks"]
        tracks.insert(int(row), tracks.pop(drag["row"]))
        drag["row"] = int(row)
        show([drag["row"]])
    tree.bind("<ButtonPress-1>", press, add="+")
    tree.bind("<B1-Motion>", motion, add="+")
    tree.bind("<Delete>", lambda e: remove())

    ttk.Button(top, text="Choose...", command=choose_card).pack(side="left")
    for text, command in [("Add tracks...", add_tracks), ("Move up", lambda: move(-1)), ("Move down", lambda: move(1)),
                          ("Remove", remove)]:
        ttk.Button(buttons, text=text, command=command, width=14).pack(pady=2)
    ttk.Button(bottom, text="Write tracks to the card", command=write).pack(anchor="e")
    root.mainloop()


if __name__ == "__main__":
    run_window()
