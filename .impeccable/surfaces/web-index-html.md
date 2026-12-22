---
version: 1
slug: "web-index-html"
primary_target: "web/index.html"
related_targets: []
---

# VaultSpec Mail web inbox

Scope: the web app's inbox at mail.vaultspec.me (prototype with sample data first): sidebar, message list, reading pane, move-to-section, custom sections, sorting rules, compose. Mode: Operate.

Audience: people moving from Gmail or Proton who want private mail; later business teams. Job: read and act on mail fast, and correct the sorting when it is wrong.

Constraints: same app look as VaultSpec Pass for the web (tokens in pass-FE web/src/styles.css: near-black or white grounds, system font, ember-to-pink primary, 14/20/28 radii), light and dark following the system. Sorting happens on the device; the UI must say so without lecturing. Claims about encryption must be exact: VaultSpec-to-VaultSpec mail is end-to-end encrypted; outside mail is encrypted on arrival.

## Direction contract

THESIS: Sections are places, not filters. Every section, built-in or custom, lives in the sidebar with its own count and colour, and every message can say why it is where it is and be moved with one menu. Refuses the category default of hidden category tabs whose logic nobody can see or correct.

OWN-WORLD: VaultSpec app shell: #0b0b0c ground (white #f2f2f4 in light), #1b1b1e surfaces, hairline #29292d dividers, system sans, ember-to-pink pill for the one primary action. Colour does a job: each section owns an ink dot (Primary white, Work cobalt, Transactional green, Updates violet, Newsletters amber, Social magenta, custom sections pick their own) that repeats in the sidebar, list, reader and menus.

STORY: The user sees their mail already sorted, understands it was sorted on their device, opens a message, sees why it landed there, moves it if wrong and ticks "Always for this sender", and finds that rule later in Sorting rules where they can edit or delete it.

FIRST VIEWPORT: 248px sidebar (New message, Sections with counts, Folders, Sorting rules), 420px list headed by the section name and its one-line definition, reading pane with action bar (Reply, Archive, Move to section, Delete), sender with encryption line, body, and the "In Transactional because…" line with "Not right?". Primary action New message top of sidebar.

FORM: Sections in the sidebar, position 2 of the dealt three (third card), seed:dc1f9ba483799642

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
