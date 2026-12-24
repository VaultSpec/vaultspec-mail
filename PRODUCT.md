# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

Web first (mail.vaultspec.me), then Android (Jetpack Compose). iPhone, Mac, Windows and Linux follow.

## Users

People moving from Gmail or Proton who want mail only they can read, reading and clearing their inbox several times a day on a laptop and on their phone. Their job: read and act on mail fast, and correct the sorting when it's wrong. Later, business teams through VaultSpec for Business.

## Product Purpose

VaultSpec Mail is encrypted email with an inbox that sorts itself on the person's own device into sections (Primary, Work, Transactional, Updates, Newsletters, Social, Spam and sections they make). Success: people trust it with their main address, and fixing a wrong sort takes one move that sticks.

## Positioning

Post-quantum encryption (X-Wing, AES-256-GCM, Ed25519 and ML-DSA-65) with keys only the person's devices hold, and sorting that runs on the device, so the server never learns what a message is about. Every section is visible and correctable: a message can say why it's where it is, and "Always for this sender" makes a rule the person can read and edit later.

## Operating Context

- One VaultSpec account for Mail, Pass and Authenticator; one username gives name@vaultspecmail.com and name@vaultspec.me.
- Our own mail server on AWS (Haraka, rspamd); the Mail API stores only sealed summaries and bodies.
- Rules and sections are saved in an encrypted settings blob shared by every device.
- Status of the service: status.vaultspec.me.

## Capabilities and Constraints

- Encryption claims must be exact: mail between VaultSpec addresses is end-to-end encrypted; mail from outside is encrypted when it arrives (the server sees it only while sealing it); mail sent outside leaves through our server.
- Sorting happens on the device; say so without lecturing.
- Early access: outside delivery waits on AWS opening port 25.
- Android releases go through Google Play only.

## Brand Commitments

- Name: VaultSpec Mail, part of the VaultSpec family (Pass, Authenticator).
- The Mail icon: the VaultSpec twelve-bar mark with an envelope cut out. Since the 24 Dec 2026 redesign ("Security envelope", calm and dense; the user: "need to change the logo color as well") it sits on solid wax-seal red #A3242B, replacing the old violet gradient. The app's paper, navy ink and wax red apply on the web and, next, on Android.
- Don't call paid VaultSpec products free in new copy.

## Evidence on Hand

- Real app screenshots with sample mail (web/public/landing/screenshots/). Sample people and messages in web/src/data.ts are made up and must stay labelled as samples where shown.
- No testimonials, customer counts or benchmarks exist; don't invent them.

## Product Principles

1. Sections are places the person can see and change, never hidden logic.
2. Say exactly what's encrypted and how; never round up.
3. One account, one look across the family, with each product's own colour.
4. The phone app is the same inbox as the web, not a different product.

## Accessibility & Inclusion

WCAG 2.2 AA on the web; on Android, TalkBack labels, 48dp targets and text up to 200%. Colour is never the only signal: section names sit beside their dots.
