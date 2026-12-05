# Strength Trainer — what it is and how it differs

A workout tracker for my wife, at `/strength/`. It is the Shoulder Trainer with
everything that belongs to a shoulder rehab taken out, her own starting
programme in place of mine, its own colours, and its own data store.

## Separate from the other two apps

All three apps are served from one origin, so browser storage would be shared
if they did not keep apart on purpose:

| | Shoulder Trainer | Gym Trainer | Strength Trainer |
|---|---|---|---|
| path | `/` | `/gym/` | `/strength/` |
| IndexedDB | `shoulder-trainer` | `gym-trainer` | `strength-trainer` |
| draft key | `shoulder.capture.draft` | — | `strength.capture.draft` |
| backup `app` | `shoulder-trainer` | `gym-trainer` | `strength-trainer` |
| cache | `shoulder-trainer-vNN` | `gym-trainer-vNN` | `strength-trainer-vNN` |

Nothing of hers reaches mine, and a backup file from one app is refused by the
others by name.

## What it keeps

The whole core, unchanged: sessions as data, the exercise library (one exercise
by name, in any number of sessions or none), home-vs-gym weights per exercise,
named levels, machine levels, part-done sessions, saving every set the moment
it is ticked, the weekly plan, per-exercise charts with editable data tables,
history, the exportable progress report (screen, email, plain text and PDF),
Apple Health import, and backup/restore.

## What it leaves out

Physio appointments, injury breaks, runs, swims, bike rides, blood pressure,
meditation, and the AI coach — with their screens, their entry types, their
chart series, their report sections and their styles. The report was shaped
around *since your last physio visit*; it now opens on the current programme.
The timeline holds workouts only. Three tabs, not four: Home, Progress,
Exercises.

Roughly a third of the source went with them: 4,966 lines down to 3,319.

## Her programme

Seeded once, hers to edit from the phone.

- **A · Lower Body** — Goblet Squat 10 kg 3×12, Romanian Deadlift 20 kg 3×10,
  Split Squat 8 kg 3×10, Glute Bridge bodyweight 3×15, Calf Raise 10 kg 3×15
- **B · Upper Body** — Dumbbell Bench Press 8 kg 3×10, Seated Row 20 kg band
  3×12, Shoulder Press 6 kg 3×10, Lat Pulldown level 4 3×12, Bicep Curl 5 kg
  3×12, Triceps Pushdown 15 kg band 3×12
- **C · Core & Mobility** — Plank 3×30 s, Dead Bug 3×12, Pallof Press 15 kg
  band 3×12, Bird Dog 3×10, Hip Flexor Stretch 3×30 s

Mon / Wed / Fri to start with. Places are **Home** and **Gym**. The log starts
empty — no seeded history.

## Colours — amethyst and gold

Purple carries everything that has to be read: buttons, links, chart lines,
the active tab. Gold is the reward colour and nothing else: a set marked off,
a finished row, the chart's latest point. It never carries white text — a
`--done-ink` token puts near-black on it. Red is left alone so a delete button
and a skipped exercise still look like a warning.

```
--page #faf7f0   --ink #1f1a2b    --accent #6b3fa0
--done #e8a81c   --done-ink #2e2206   --danger #b3372f
```

Session tints run violet (A), gold (B), teal (C), then teal-blue, rose, amber,
slate, sand for any she adds.

## Tests

`tests/strength.test.js` — 56 checks: identity and data separation, the palette
tokens and the contrast rule on gold, her programme and weekly plan, the
machine-level and seconds units, saving a set without pressing Save, every
removed route falling back to home rather than erroring, and all four report
renderers numbering their sections from one with no mention of a physio.
