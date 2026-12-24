---
version: 1
slug: "web-app-index-html"
primary_target: "web/app/index.html"
related_targets: ["web/src/App.tsx"]
---

# Mail web app (the inbox)

- **Scope:** the signed-in Mail web app at /app/: side bar, list, reader, compose, menus, sorting rules, sign-in and sign-up, and Settings later. The product page (web/index.html) is a separate surface.
- **Mode:** Operate.
- **Audience and job:** people moving from Gmail or Proton, reading and clearing mail several times a day on a laptop and a phone; read and act fast, fix a wrong sort in one move.
- **Answers (24 Dec 2026):** calm and dense; everything redesigned; new colours for the app and the logo (the violet gradient goes).
- **Constraints:** exact encryption claims (PRODUCT.md); WCAG 2.2 AA; standard web controls; light and dark themes.
- **Open decisions:** Settings page sections (plan in PLAN-addresses-settings.md); product page restyle.

## Direction contract

**THESIS:** Mail looks like the inside of a security envelope: quiet white paper and navy ink, with the fine tint pattern that hides a letter appearing only where something is still sealed. It refuses the category default of a grey three-pane app with one bright gradient accent.

**OWN-WORLD:** Paper white #fbfbf8 and a cool blue-grey side bar; navy ink #16213a for text and primary buttons; blue-grey tint lines (#5d6b85) drawn as fine crossed hatching; wax-seal red #a3242b for the seal mark, unread and danger. Public Sans for the interface, Source Serif 4 for message subjects and pane titles, the way a cheque sets its payee in a serif. Square-ish 6px corners, hairline rules, no shadows on panes, no gradients.

**STORY:** The person sees their sections, a dense list where unopened mail still carries the tint band, and the open message under an envelope header naming the address it was sealed for. They read, reply, archive or move it, and see why it was sorted where it is.

**FIRST VIEWPORT:** Three panes at 1440: side bar 232px (logo, New message in navy, sections with colour squares and counts, folders, account), list 430px (serif pane title, search, 60px rows, a 10px tint band on unopened rows), reader (an 86px tint envelope header with the red seal and "Sealed for <address> · opened on this device", the action bar, serif subject, body at 15/1.65, the why-sorted note with Not right?). Primary action: New message, top of the side bar.

**FORM:** Security envelope, position 1 of 7 in the grounded list (shown as Impeccable's pick), seed:31b6b4bc7a1aaaf3. Signature move: the tint pattern is the encryption state; opening a message lifts the tint off its row and settles it into the reader's envelope header.

**FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
