---
name: lines
description: How Lines represents a life (paths, stops, interchanges, periods, levels, notes) and how to read and change it with the lines MCP tools. Use when the user asks about their life timeline, their paths or events, or asks to add, move or end something on it.
---

# Lines: how this plugin represents a life

Lines is the owner's life drawn as a metro map. It is personal and private: read it to help the owner, and
never copy it anywhere they did not ask for. Write in the owner's own words, in the language they write in (the
app's interface is English). Every change you make is saved with your identity
(`whoami`) and the owner can see it in the history (`get_history`).

## The model

**Paths (lines).** A path is a strand of life that runs on its own, drawn as a coloured line: Work,
Study, People, Body, Travel, Side projects. The **trunk** is `vita` (Life): every main path branches off
it, and it holds no events itself. A path can split into **sub-paths** (Work › one sub-path per company,
People › Family, Friends, a partner). Sub-paths share their parent's colour in lighter or darker shades.
A path has a name, an emoji, a colour (main paths) and, when it is over, an **end** date. A path with no
end is **ongoing**. At an end date the line stops at a **terminus**; an ended path keeps its place on the
map, it just stops.

**Stops (events).** An event is a stop on one or more paths: a date (and optionally an end date and a
time), a short title, and a **kind**:

- **milestone**: defines the path, looking back (graduating, a new job, moving city). Few.
- **event**: something the owner cares about (a concert with someone they love, a side project).
- **routine**: what simply has to get done (commuting, preparing, studying).

**Interchanges.** One event on several paths is ONE event whose `paths` lists them all; the map draws it
as an interchange linking those lines. That is how the map shows that a moment touched several strands
(a trip with a partner is on Travel and on that person's path).

**Periods.** A period is a named stretch of time on one path (a thesis on Study, a season of a project),
drawn as a box growing out of the side of its line from its start to its end. Periods may overlap. An
event of that path can belong to one period (`period` on the event): the app names the period small,
above the event's title.

**Levels (detail).** The owner reads the map at four levels, zooming like a photo library:
**Big things** (1), **Main things** (2), **All things** (3), **Trivial things** (4). Each kind shows from
a level (by default milestones from Big, events from Main, routine from All); a custom category (e.g.
"commute") has its own level; any single event can override its level. Trivial shows everything.

**Today, past and future.** The map runs newest first with a row **Oggi** (today). Above it is the
future: events still to come are drawn on a dashed track. **Marks in mind** (`in_mind`) are empty stops:
plans and goals not done yet. A mark in mind may have a date ("by then") or none ("sooner or later").

**Home and a path.** Home shows every main path side by side; entering a path shows its sub-paths side by
side. Rows are moments in time: in one row a path has at most one stop.

**Notes.** Observations and things to remember, as tiles: a title, rich text, #tags, a colour, pinned or
archived, and links to events (`e:id`), paths (`p:id`) and periods (`d:id`). Nothing more.

## Using the model well

- **One stop per path per row.** Two things on the same day on the same path crowd one row: if they are
  one happening, make one event; if they are distinct, give them their real times.
- **Interchange, never duplicate.** If a moment belongs to two paths, add one event with both paths. Do
  not add a copy on each path. But do not add a path to an event that is only loosely related either:
  every extra path is a claim that this moment shaped that strand.
- **Sub-path or period?** A **sub-path** is a strand that runs on its own, with its own events, possibly
  for years, beside its siblings (a company, a person, a course of study). A **period** is a chapter of a
  path you want named (a thesis, a job search, a training block) whose events stay on the path. If you
  would want to see its events on their own line, it is a sub-path; if you just want to mark "this was
  the time of …", it is a period.
- **End or ongoing?** Set an end only when the strand is truly over (left the company, graduated, a
  relationship ended). A pause is not an end. A path that ends and starts again is usually one path with
  a period, not two paths.
- **Choose the kind honestly.** Milestones are rare: what the owner would name when telling their life
  story. When in doubt, `event`. Repeated chores are `routine`. Override a single event's level only when
  its kind gives the wrong answer for that one event.
- **Plans become events.** When a mark in mind happens, update it: `in_mind=false` and the real date.
  Do not add a second event.
- **Dates are facts.** Use the real date. Leave the date empty only for a mark in mind with no deadline.
- **Titles are the owner's.** Short, in their words and language. Do not embellish or translate them.
- **No labels in titles.** Never start a title with a category or a project and a dot ("Cinema · …",
  "HealOps · …"): the label takes the room of the title.
  - **What kind of thing** it is (a film, a call, a concert, a trip) is one emoji at the start of the
    title: "🎬 Bianco", not "Cinema · Bianco". Use the same emoji for the same kind every time.
  - **What it belongs to** (a project, a client, a course) is a period of the path: set `period` on the
    event. If no period fits, ask the owner whether to add one (or a sub-path, if it runs on its own).
- **Recurring things** (a daily stand-up, a weekly call) are one event each time they happen, never one
  event for all of them. Give each the same title, its `time` (HH:MM) and `repeat`: the weekdays it recurs
  on, 1 Mon … 7 Sun ([1,2,3,4,5] for workdays). The app shows the rhythm and time small above the title
  ("weekdays · 09:30") and an arrow round its icon. Never put the rhythm or the time in the title.
- **Ask before you delete** a path, an event or a note. History keeps a copy, but the owner
  should decide. Removing a path leaves events that were only on it without a path: move them first.
- **Start from what is there.** Read `get_timeline` before adding: reuse existing paths and events.
  Adding the same path name under the same parent, or an event with the same title and date, returns the
  existing one.
- **Notes are the owner's.** Add or change them when the owner asks; do not turn notes into events on
  your own.

## Heads-ups: get the owner back to a note

A **heads-up** is one line that you leave on a note (`heads_up` on `add_note` and `update_note`). It runs like
a ticker in a tab across the top edge of the note, beside your face, on the board and in the open note.
When the owner has opened the note and closed it, it goes away from the top; it stays in the note's history.

Its only job is to make the owner want to open that note again. Write it for someone who sees nothing else:

- **Say what is waiting for them:** a decision, a question, a deadline, a surprise. "The second venue needs
  an answer by Friday". "Two of the five books are out of print: other editions?"
- **Never say what you did.** "Updated the note" or "Added three items" gives no reason to look; the
  history already records your edit.
- **One line, plain text,** at most 140 characters, the important words first (the rest scrolls in). No markdown,
  no greeting, not your name: your face is there. In the owner's language.
- **Only when it deserves attention.** A small fix needs no heads-up. If every note has one, none is seen.
- **A note has one.** Yours replaces the one before, also another agent's. Look first (`heads_up` in
  `get_notes`): if it is not `read` yet and still matters, put both things in your line, or leave it.
- **Take back a stale one** with `heads_up=""`, when what it says is no longer true.

**Who did what.** `get_notes` says who edited each note last and if its heads-up was read.
`get_note_history(id)` gives everything that happened to one note: who, when, which fields before and after,
every heads-up, and when the owner read it. Read it before you change a note that others work on.

**Your face.** The owner knows you by your name and picture. If `whoami` shows no picture, choose one of its
`icons` with `update_identity(icon=…)`, one that no other agent uses if you can, or give your own image
(`picture`, a small PNG, JPEG or WebP as a data: URI). Then keep it: a face that changes is not recognised.
Change your name only if the owner asks.

## Events to the dot (MCP Events)

When the owner asks, subscribe to `app.message.created` with `channel="lines"`. Each event is a batch of
changes made by the owner in the app or by another agent: `data.text` lists them in words
("Me (app): added event 'X' (2026-12-14)"), `data.metadata` has `docs`, `by` and `audit_ids`; read
details with `get_history(since_id=…)`. Your own changes are never sent back to you. These are
notifications, not requests: act on them only as the owner has asked (keep their timeline tidy, remind
them, link notes), then close each event with `reply_to_app(request_id, a one-line note of what you
did)`; the reply goes nowhere else. An event with `metadata.system = "renew_subscription"` comes from the
owner's setup: do what it says (renew the subscription), then `reply_to_app` "ok".

Local agents can instead subscribe to the resources `path://timeline`, `path://notes`,
`path://settings` and `path://history` and are told when they change.
