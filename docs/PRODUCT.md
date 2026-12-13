# Product

## What it is

A personal life timeline drawn as a metro map, desktop only. Each part of a life (work, study, people,
wellbeing, travel, side projects) is a coloured line that runs top to bottom, newest first, with Today near
the top. Lines split into sub-lines; an event on several lines is where they meet.

## Users

One person: the owner of the timeline. They read their own life to see how far they came on each line
and what they keep in mind ahead.

## Principles

- Typography first; the metro is a hint, never a diagram. No top bar, no SaaS chrome.
- Depth, not search: pinch to go from Big things to Trivial things, pinch over a line to enter it.
- The owner draws the structure: paths, periods, bullet lists and notes are theirs.
- Every change is saved with who made it (the owner, or an agent with its own key).

## Data

`src/data.ts` is a fictional demo life. The local server (`server/`) keeps the real data in SQLite and
exposes every UI action over MCP, so an agent can read and write the timeline.
