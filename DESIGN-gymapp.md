# Yeah That's Gym App — what it is and how it differs

A workout tracker for my wife, at `/gymapp/`. It is the core of the Shoulder
Trainer and nothing else: capture a session, see the weights go up. Red on
charcoal, its own name, its own store.

The old address `/strength/` still works — it redirects — so a link already
shared keeps working.

## Separate from the other two apps

All three are served from one origin, so browser storage would be shared if
they did not keep apart on purpose:

| | Shoulder Trainer | Gym Trainer | Yeah That's Gym App |
|---|---|---|---|
| path | `/` | `/gym/` | `/gymapp/` |
| IndexedDB | `shoulder-trainer` | `gym-trainer` | `strength-trainer` |
| draft key | `shoulder.capture.draft` | — | `strength.capture.draft` |
| backup `app` | `shoulder-trainer` | `gym-trainer` | `strength-trainer` |
| cache | `shoulder-trainer-vNN` | `gym-trainer-vNN` | `strength-trainer-vNN` |

The store names here are the ones the app was born with, under its first name.
They are deliberately **not** renamed: browser storage belongs to the whole
site rather than to one folder, so leaving them alone is what let the app move
from `/strength/` to `/gymapp/` without losing a workout. A backup file from
one app is still refused by the others by name.

## What it has

Sessions as data (add, rename, retire, pick their weekdays). An exercise
library — one exercise by name, in any number of sessions or none. Four load
kinds: kilos, band by colour, band by kilos, machine level, plus bodyweight
and held-for-seconds. Weights that vary by place (Home / Gym), each keeping its
own. Named levels for exercises that get harder without getting heavier. Saving
every set the moment it is ticked, so a forgotten Save loses nothing.
Part-done sessions that can be picked up later. The weekly plan. A chart per
exercise with an editable data table under it. History. Backup and restore.

## What it does not have

The AI coach, the physio/progress report in all four renderings, the PDF
writer, the Apple Health import, blood pressure, meditation, runs, swims,
rides, injury breaks and physio appointments — with their screens, entry types,
chart series, report sections and styles. Three tabs: Home, Progress,
Exercises. The timeline holds workouts only.

The source is 2,384 lines against the shoulder app's 4,966.

## Her programme

Seeded once, hers to edit from the phone.

- **A · Lower Body** — Goblet Squat 10 kg 3×12, Romanian Deadlift 20 kg 3×10,
  Split Squat 8 kg 3×10, Glute Bridge bodyweight 3×15, Calf Raise 10 kg 3×15
- **B · Upper Body** — Dumbbell Bench Press 8 kg 3×10, Seated Row 20 kg band
  3×12, Shoulder Press 6 kg 3×10, Lat Pulldown level 4 3×12, Bicep Curl 5 kg
  3×12, Triceps Pushdown 15 kg band 3×12
- **C · Core & Mobility** — Plank 3×30 s, Dead Bug 3×12, Pallof Press 15 kg
  band 3×12, Bird Dog 3×10, Hip Flexor Stretch 3×30 s

Mon / Wed / Fri to start. Places are **Home** and **Gym**. The log starts empty.

## Colours — red on charcoal

Dark throughout; `color-scheme: dark` on the root so the native date picker,
selects and scrollbars follow without being restyled.

Two reds, because one cannot do both jobs. `--accent` is the lighter one, for
anything drawn as text or a line on the dark ground; `--accent-fill` is deeper,
so white text on a filled button still clears 4.5:1. Grey carries the structure.
A finished set is the one thing that is neither: pale, so it reads instantly
against every red button on the screen, with a red hairline round the row.

```
--page #16181c   --surface #1e2127   --raised #272b32
--ink #f1f3f6    --ink-2 #b4bbc5     --muted #848c98
--accent #ff5f58 --accent-fill #d6342f --accent-soft rgba(255,95,88,.14)
--done #e7eaef   --done-ink #16181c  --done-ring rgba(255,95,88,.42)
```

Session tints run red (A), slate (B), teal (C), then teal-blue, violet, amber,
sage, clay for any she adds — each a dark ground with light ink.

**One caveat, said once:** red is now the brand *and* the colour of a delete
button. Destructive actions are outlined rather than filled to keep them
apart, and they still ask before they act, but the signal is weaker than it was
when the brand was not red.

## The icon

Charcoal ground, red dumbbell, the name under it in grey and white. iOS also
prints the app's name beneath the icon on the home screen, from
`apple-mobile-web-app-title`, which is the short `Gym App`.

## Tests

`tests/gymapp.test.js` — 43 checks: the name in every place it appears, the
store names that must not change, the palette tokens, five **measured**
contrast ratios rather than asserted ones, a sweep for any near-white block
left over from the light design, her programme and weekly plan, saving a set
without pressing Save, a finished row ringed in red, every removed route
falling back to home instead of erroring, no removed function still shipped,
and the old `/strength/` address redirecting to the new one.
