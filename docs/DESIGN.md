---
name: Lines
description: A personal life timeline drawn as a metro strip map on enamel-dark signage.
colors:
  ground: "#0e1012"
  plate: "#15181b"
  rule: "#24282d"
  enamel: "#f1eee6"
  enamel-bright: "#ffffff"
  muted: "#a1a6ab"
  dim: "#7d8389"
  roundel-ink-light: "#f7f5ef"
  line-studio: "#F2B705"
  line-lavoro: "#E4322B"
  line-persone: "#1FA05A"
  line-benessere: "#2C7BE5"
  line-altrove: "#F07F2D"
  line-cantieri: "#A866D1"
typography:
  station:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(28px, 3vw, 48px)"
    fontWeight: 600
    lineHeight: 0.95
    letterSpacing: "-0.01em"
  station-major:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(34px, 3.6vw, 58px)"
    fontWeight: 700
    lineHeight: 0.95
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "40px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.01em"
  route-here:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "36px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.005em"
  year-numeral:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1
  title:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1
  date:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "tnum"
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  list:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.3
  label:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.14em"
  label-meta:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "0.08em"
rounded:
  tag: "3px"
  plate: "4px"
  card: "6px"
  full: "999px"
spacing:
  gutter: "32px"
  gutter-phone: "16px"
  route-strip: "84px"
  column-heads: "52px"
  date-column: "108px"
  panel: "400px"
  row: "136px"
  row-narrow: "104px"
components:
  button-enter:
    backgroundColor: "{colors.enamel}"
    textColor: "{colors.ground}"
    rounded: "{rounded.full}"
    padding: "0 16px"
    height: "40px"
  button-enter-hover:
    backgroundColor: "{colors.enamel-bright}"
    textColor: "{colors.ground}"
  button-quiet:
    backgroundColor: "{colors.rule}"
    textColor: "{colors.enamel}"
    rounded: "{rounded.full}"
    padding: "0 14px"
    height: "34px"
  button-close:
    backgroundColor: "{colors.rule}"
    textColor: "{colors.enamel}"
    rounded: "{rounded.full}"
    padding: "0 12px"
    height: "28px"
  tag-capsule:
    backgroundColor: "{colors.enamel}"
    textColor: "{colors.ground}"
    rounded: "{rounded.tag}"
    padding: "3px 6px 2px"
  plate-oggi:
    backgroundColor: "{colors.enamel}"
    textColor: "{colors.ground}"
    rounded: "{rounded.plate}"
    padding: "14px 20px"
  hover-card:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.enamel}"
    rounded: "{rounded.card}"
    padding: "18px 20px 6px"
  network-item-hover:
    backgroundColor: "{colors.plate}"
    rounded: "{rounded.plate}"
    padding: "7px 8px"
  roundel-m:
    rounded: "{rounded.full}"
    size: "30px"
  route-strip:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.muted}"
    height: "84px"
    padding: "0 32px"
  station-row:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.enamel}"
    typography: "{typography.station}"
    height: "136px"
  station-row-active:
    backgroundColor: "{colors.plate}"
  branch-group:
    textColor: "{colors.enamel}"
    typography: "{typography.list}"
    padding: "0 0 0 22px"
---

# Design System: Lines

## Overview

**Creative North Star: "The Platform Sign"**

The interface is metro signage at night: an enamel-dark graphite ground, warm white lettering, and line colours that behave like a transit network, not like a palette. Type does the heavy work. Station names are set large in a condensed sans, the way a platform sign names the stop you are at, and everything else (dates, counts, labels) stays small, tabular and quiet beside them.

The map is the layout. A vertical strip map runs top to bottom: a date column, a track column where coloured lines run and split, and a wide name column. Depth is navigation: entering a line makes the trunk fan out into its branches, and the route strip at the top always reads as a line of roundels back to the start. A sticky right panel either explains the stop under the pointer or shows the whole network with "Sei qui".

Density is calm at rest and rich on demand. A resting row shows only its date and its name; roundels, counts and interchange tags appear on hover, focus or pin. Surfaces are flat; depth comes from tone (ground, plate, rule) and from the drawn tracks.

**Key Characteristics:**
- Enamel-dark ground with warm white type; colour belongs only to lines.
- Huge condensed station names, small tabular dates.
- Map vocabulary for every mark: roundels, tracks, ticks, rings, white capsules.
- Flat surfaces, tonal layering, one soft shadow on the floating hover card only.
- Details on demand: hover, focus or pin reveals what a stop holds.

## Colors

A near-black enamel ground and warm white type carry the whole interface; saturated colour appears only as metro line identity.

### Primary
- **Warm Enamel** (`enamel`): all primary type, the root line "Vita", focus rings, interchange capsules, the Oggi plate, the "Sei qui" tag and the primary pill button. It is the signage white, slightly warm, never pure white at rest.
- **Lamp White** (`enamel-bright`): hover state of the primary pill only.

### Secondary
The line colours. Each top-level line owns one: **Studio Yellow** (`line-studio`), **Lavoro Red** (`line-lavoro`), **Persone Green** (`line-persone`), **Benessere Blue** (`line-benessere`), **Altrove Orange** (`line-altrove`), **Cantieri Purple** (`line-cantieri`). They fill roundels, draw tracks, route-strip segments, fan strokes, branch lines and stop ticks.

### Neutral
- **Enamel Night** (`ground`): page ground, sticky strip and column heads, the narrow-screen sheet, the inner fill of rings.
- **Lit Plate** (`plate`): the active row wash, the hover card, hover fill of network items.
- **Track Rule** (`rule`): 1px dividers under the strip and heads, the panel's left edge, quiet button fills.
- **Station Grey** (`muted`): secondary type: inactive route stops, captions, panel dates, counts, future rows.
- **Platform Dim** (`dim`): tertiary labels: the year under a date, column head label, network counts.
- **Roundel Light Ink** (`roundel-ink-light`): code text on dark-enough line colours inside roundels.

### Named Rules
**The Colour Is a Line Rule.** Saturated colour marks line identity only: roundels, tracks, segments, branch lines, ticks. Text, panels and pill buttons stay enamel and graphite.

**The Shared Hue Rule.** A sub-line takes its parent's hue, one lightness step per sibling: the parent colour itself, then 34% toward white, 30% toward black, 56% toward white, repeating. Never give a branch a new hue.

## Typography

**Display Font:** Barlow Condensed (with Arial Narrow, sans-serif), weights 500, 600, 700
**Body Font:** Barlow (with system-ui, sans-serif), weights 400, 500, 600

**Character:** One family in two widths, like transit lettering: the condensed cut names places at sign scale, the regular cut carries small print. Numbers are tabular everywhere.

### Hierarchy
- **Station** (`station`, `station-major` for high-weight stops): the event name in each row, at most two lines, balanced wrap, three lines on phones (24px, 28px major).
- **Headline** (`headline`): the title of the stop in the panel; 32px on phones, 28px in the hover card.
- **Route here** (`route-here`): the current stop in the route strip; earlier stops are 600 24px in Station Grey (18px and 26px on phones).
- **Year numeral** (`year-numeral`): replaces the small year under the date at each change of year, so years read as section markers in the date column.
- **Title** (`title`): line group heads and branch heads in the panel (22px and 20px), the network heading (28px), network names (600 18px).
- **Date** (`date`): row dates (600 19px), panel dates under the headline (600 20px, Station Grey), list dates (600 14px).
- **Body / List** (`body`, `list`): base text and panel list items.
- **Label** (`label`, `label-meta`): uppercase tracked Barlow, for column heads, the inline "Oggi" before the date, branch counts, the "Sei qui" and interchange tags, and the row meta line. A label sits beside or below what it describes, or heads a table column; it never sits above a heading.

### Named Rules
**The Sign Scale Rule.** Place names are the largest thing on screen and are always condensed. Metadata is small, uppercase or tabular, and never competes.

**The Date Below Rule.** In the panel the date follows the headline in condensed Station Grey; nothing labels a heading from above.

## Layout

A three-column strip map: date column (108px), track column (width computed from the number of branches), name column (fluid). On wide screens a 400px sticky panel sits to the right behind a 1px rule. A sticky route strip (84px) and sticky column heads (52px) stay on top; the panel sticks below both and scrolls on its own.

Rows have a fixed height (136px wide, 104px below 1080px) so tracks can be drawn on an exact grid; each stop sits at the vertical centre of its row. Branch columns are 42px apart (20px on phones), with the trunk at 16px (10px on phones). Page gutter is 32px (16px on phones); the board ends with 40vh of space so the last stop can reach the reading line.

Responsive behaviour is set by width classes, not media queries:
- **Below 1080px (narrow):** the panel becomes a bottom sheet (max 58vh), hidden until a stop is pinned or "La rete" is toggled in the strip, which replaces the today date. Between 760px and 1080px, hovering a stop that groups events shows a floating hover card under (or above) the row.
- **Below 760px (small):** strip 64px, heads 44px; the date column and caption go away, and the date moves into the row's meta line; condensed names step down.

When the owner enters a stop, the clicked station is kept under the pointer after the split.

## Elevation & Depth

Flat by default. Depth comes from tonal layers: Enamel Night ground, Lit Plate for active and floating surfaces, Track Rule for dividers. The drawn tracks give the only real sense of space. One shadow exists, on the floating hover card that overlaps the board on narrow screens.

### Shadow Vocabulary
- **Hover card lift** (`box-shadow: 0 18px 40px -12px rgb(0 0 0 / 0.7)`): only on the floating card over the board.

### Named Rules
**The Flat Sign Rule.** Panels, rows, sheets and buttons have no shadow. A surface earns a shadow only when it floats over the map.

## Shapes

Two families of form. Map marks follow transit drawing: full circles for roundels and rings, stadium capsules for interchanges, square-ended bars for ticks and line ends. Interface chrome is softly squared: 3px tags, 4px plates and list hovers, 6px hover card, full pills for buttons.

Track geometry: lines are 8px wide (5px on phones); a branch leaves the trunk at 45 degrees and runs straight down; a closed line returns to the trunk and ends with a 24 by 6 bar; future stops on an open line are dashed (2 on, 10 off, round caps) and shown at half opacity. The parent trunk is a 3px line at 35% opacity. Stop marks: a 16 by 8 line-coloured tick (22 wide when active) for a single stop, a white ring (radius 9, 11 when active, 4px stroke) for a station that groups branches, a white capsule 22px high spanning all touched lines for an interchange.

## Components

### Buttons
- **Shape:** full pills (999px).
- **Primary (Entra in ...):** Warm Enamel fill, Enamel Night text, 40px high, Barlow 600 15px. Hover goes to Lamp White over 0.15s.
- **Quiet (La rete, Chiudi):** Track Rule fill, enamel text; 34px for the toggle, 28px with 12px text for close.
- **Focus:** 2px enamel outline, 3px offset, on every interactive element.

### Chips
- **Capsule tag:** Warm Enamel fill, Enamel Night text, uppercase label type, 3px corners. Used for "Interscambio" in the row meta line and "Sei qui" in the network.

### Cards / Containers
- **Oggi plate:** a full-width Warm Enamel sign in the name column with "Oggi" in condensed 700 34px and the long date in uppercase label type beside it (baseline aligned). It marks the present between past and future rows.
- **Hover card:** Lit Plate, 1px Track Rule border, 6px corners, the only shadow; shows up to three events per branch and a "Clic per entrare" hint.
- **Panel / sheet:** no fill on wide screens (ground with a 1px left rule), ground with a top rule as a bottom sheet.

### Navigation
- **Route strip:** roundels joined by 36px by 6px line-coloured segments (18px on phones). Earlier stops in Station Grey brighten on hover; the current stop is larger and enamel. When the current line has branches, a small fan of their colours follows it and animates open with the split. The right end shows today's date or the "La rete" toggle.
- **Column heads:** one small roundel per branch, centred over its track, scaling to 1.15 on hover; clicking enters that line.
- **La rete:** the full line tree, indented 22px per depth, each item a roundel, a condensed name and a count; lines on the current route are enamel and bold, the current line carries "Sei qui". Shown in the panel when nothing is hovered, and again on mouse leave.

### Roundel (signature)
A full circle in the line colour with its short code in condensed 700 (two-character codes stretch to a stadium). Sizes: 18/11, 24/13, 30/16, 40/21 (diameter/type px). The code ink is whichever of Enamel Night and Roundel Light Ink has more WCAG contrast on the line colour (dark when relative luminance > 0.18); all six top-line colours take dark ink.

### Station Row (signature)
A full-width button: date column, track column, name column. At rest it shows the date and the station name only. On hover, focus or pin the row gets a Lit Plate wash, the name nudges 6px right (0.25s), the stop mark grows, coloured spark strokes fan out from a grouping ring toward its branches (0.4s draw), and the meta line appears with interchange tag, roundels and count. Future rows set name and date in Station Grey. Rows arrive with a 10px rise over 0.5s, staggered 22ms per row up to 14 rows.

### Branch Group (signature)
In the panel, each branch is a small track: a 3px line in the branch colour descends from its roundel and every event in the list hangs on it with an 8 by 3 tick, date in condensed grey, title in list type. It is the strip map in miniature, not a decorative edge.

## Do's and Don'ts

### Do:
- **Do** set every place name in Barlow Condensed at sign scale, and keep dates tabular.
- **Do** keep rows quiet at rest: date and name only; reveal roundels, counts and the Interscambio tag on hover, focus or pin.
- **Do** draw every connection with map marks: tracks for lines, ticks for stops, rings for grouping stations, white capsules for interchanges.
- **Do** derive a sub-line colour from its parent's hue with the lightness steps of The Shared Hue Rule.
- **Do** put the panel date below its headline in Station Grey.
- **Do** ease the split with a 720ms ease-out (quartic) and honour reduced motion by jumping straight to the end state.

### Don't:
- **Don't** use line colours for text, pill buttons or panel fills.
- **Don't** place a label above a heading; labels sit beside or below their subject.
- **Don't** add a shadow to anything that does not float over the map.
- **Don't** put a coloured side line on any list, card or callout; the only vertical line in a list is the branch track that descends from its line roundel, with a tick on every item.
- **Don't** introduce a hue that is not a line; new lines take a new metro colour, new branches inherit.
