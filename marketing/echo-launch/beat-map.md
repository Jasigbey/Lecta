# echo. launch film: beat map

Square 1440×1440 · 60 fps · 120 BPM · 54 beats = 27.0 s · one continuous take.
Warm off-white canvas, black UI, liquid glass over photos. Wordmark in Archivo (wdth 125, wght 800), UI in Geist.
The last frame (0:27.0) is the first frame, so the film loops.

## Music edit

Song: *Electro Dreams* by Arulo (Mixkit), measured at 119.989 BPM. Bars start at 1.59 s + 2 s·n.
Preview the edit on its own: `build/music-edit.wav`. The final mix with all sound effects: `build/mix.wav` (−14 LUFS).

| Film | Song | What you hear |
|---|---|---|
| 0:00.0–0:08.0 (beats 0–15) | 0:09.59–0:17.59 | Quiet intro with rising hats (3 bars). **Drop on beat 12 (0:06.0).** |
| 0:08.0–0:25.0 (beats 16–49) | 0:31.59–0:48.60 | Drop phrase 2, a stop on beats 46–47, **final hit on beat 48**, bass gone from 49. |
| 0:25.0–0:27.0 (beats 50–53) | 1:02.10–1:04.10 | Last breakdown bar: build, hats and bass drop out on beat 52, **beat returns on 53**. |

Cuts: a 12 ms equal-power splice at 0:08.0, where the same drop groove runs on both sides, and a 40 ms splice at 0:25.0, under the iris shutter.

## Sections and hand-offs

| Section | Beats | Time | Music | Hands off to the next by |
|---|---|---|---|---|
| Open | 0–11 | 0:00–0:06 | intro | the zoom into P2 landing full-frame on the drop |
| Glass | 12–23 | 0:06–0:11.6 | drop | P3 flooding the frame from inside the orb |
| Stage | 22–41 | 0:11–0:21 | drop | (continues into Order on the same page) |
| Order | 42–47 | 0:21–0:23.8 | drop, stop | the #1 circle flooding the frame black |
| Wall | 47–52 | 0:23.8–0:26.1 | final hit, breakdown | the print's black flooding the frame |
| Return | 52–53 | 0:26.1–0:27 | return | the last frame is the first frame |

Every hand-off happens on frames that look the same either way: P2 filling the frame, or the frame covered edge to edge by one flat shape. Floods overscale past the corners and take about 0.3 s.

## Photo slots

Swap the stand-ins in the `PHOTOS` map at the top of `film.html`. P4–P9 are labelled placeholders that show where each photo goes.

| Slot | Use | Needs |
|---|---|---|
| P1 | Iris reveal, then the bento's centre tile | Wide campus shot |
| P2-day / P2-gold | Grid tile the drop zooms into, then the relight | Aligned day + golden-hour pair, same framing |
| P3 | Lock-screen wallpaper (also a grid tile) | Portrait, calm space at the top |
| P4 | Grid tile, glass label "Timetable" | Lecture hall |
| P5 | Grid tile | Library |
| P6 | Grid tile, glass label "Chat" | Group study |
| P7 | Grid tile, glass label "AI tutor" | Desk with laptop |
| P8 | Grid tile | Campus buildings |
| P9 | Grid tile, glass label "Deadlines" | Desk with notes |
| P10 | The framed print on the wall | The one you'd frame (may repeat one above) |

## Beat by beat

SFX are Mixkit files in `assets/sfx`, placed so each one's measured loud peak lands on its event (`tools/mix.mjs`).

| Beat | Time | Music | On screen | Cursor | SFX |
|---|---|---|---|---|---|
| **OPEN** | | | | | |
| 0 | 0:00.0 | intro | First frame: **echo.** centred. Accordion squeeze: every letter slides toward the period by the same factor while its width axis narrows, so the letters stay touching. | Rests by the period, clicks it | 2608 air zoom vacuum (peak on beat 1) |
| 1 | 0:00.5 | | The dot grows into a black pill on a spring. | | 2358 long pop |
| 2 | 0:01.0 | | "Stay close to your class." rises inside the pill out of a mask line. | Drifts right | 3120 technology slide |
| 3 | 0:01.5 | | The pill settles. | Clicks the pill | 1113 click |
| 4 | 0:02.0 | | The pill rounds into a circle as six iris blades close over the label. | | 1439 camera closing lens |
| 5 | 0:02.5 | | Blades snap open onto **P1** inside the circle. | | 1433 lens shutter |
| 6 | 0:03.0 | | The circle becomes a square (corner radius springs from 50% to 4.6%). | | 3115 fast swoosh |
| 7 | 0:03.5 | | The square shrinks to tile size; the camera pulls back. | | 2620 UI zoom out |
| 8 | 0:04.0 | | Four tiles slide out from behind the centre tile's edges (a plus). | | 1105 big paper page turn |
| 9 | 0:04.5 | | Four corner tiles slide out from behind the top and bottom tiles: a 3×3 grid. | | 2380 paper quick movement |
| 10 | 0:05.0 | | The grid reflows into a bento (each row splits differently); glass labels pop on four tiles: Timetable · Chat · AI tutor · Deadlines. | Moves to P2 | 1527 glass plate slide |
| 11 | 0:05.5 | riser | Screen-studio zoom into P2. The pan comes to rest as the zoom lands. | Clicks P2, then flies out with the zoom | 1113 click + 2627 fast swipe zoom (peak on beat 12) |
| **GLASS** | | | | | |
| 12 | 0:06.0 | **DROP** | The zoom lands exactly on the drop: **P2-day** fills the square, with a small overshoot. | | (the drop) |
| 12–14 | 0:06.25–0:07.25 | | Liquid-glass word **today** pops in letter by letter on eighth notes, refracting the photo; the letters join like liquid where they touch. | | 2357 bubble pop ×5 |
| 15 | 0:07.5 | | The word melts into one glass droplet. | | 3000 liquid bubble |
| 16 | 0:08.0 | splice | The droplet falls, lands on the beat and spreads into a glass toolbar; icons pop from zero: calendar, clock, adjust, bell. | Comes in | 1531 warping slide |
| 17 | 0:08.5 | | The icons collapse, the toolbar stretches into a slider track, labels 08:00 and 19:00 are revealed by its growing edge, the knob pops on. | Clicks adjust | 1113 click + 1120 check |
| 18 | 0:09.0 | | The knob turns into a glass lens while held, magnifying the photo; a glass time chip pops up. | Presses the knob | 2936 wine glass clink |
| 19 | 0:09.5 | | Dragging relights P2 toward **P2-gold**: the light edge rakes across with the knob (a moving mask, not a crossfade). The chip ticks 08:00 CSM 491 → 15:00 CSM 481. | Drags right | 1527 glass plate slide |
| 20 | 0:10.0 | | Golden hour; the chip reads 17:00 · CSM 497 Expert Systems. | Drag ends | 2866 digital tone |
| 21 | 0:10.5 | | Released, the lens lifts off into a glass orb; the track retracts into where it was and the chip folds away. | Lets go, leaves | 1489 air woosh |
| 22 | 0:11.0 | | **P3** opens inside the orb as a circle. | | 3005 light pop |
| 23 | 0:11.3–0:12.0 | | P3 floods the frame past the corners (0.3 s), then contracts into the lock screen. | | 2621 UI zoom in |
| **STAGE** | | | | | |
| 24 | 0:12.0 | | The Dynamic Island and status bar pop on; glass clock digits rise out of a mask line: **16:50**. | | 2866 digital tone |
| 25 | 0:12.5 | | The date rises: Tuesday 1 December. | | 2577 interface click |
| 26 | 0:13.0 | | The home bar stretches into a glass Live Activity. | | 2354 message pop |
| 27 | 0:13.5 | | The Live Activity fills in: Expert Systems · CSM 497 · SCB-SF7 · in 10 min, the countdown bar draws across, the chip "Lecture 7.pdf" pops on. | | 3124 technology select |
| 28 | 0:14.0 | | Pull back: the bezel grows out of the screen edge and the lock screen becomes a phone. | | 2620 UI zoom out |
| 29 | 0:14.5 | | The Dynamic Island stretches like liquid toward the right (blur + alpha-threshold goo). | | 2358 long pop |
| 30 | 0:15.0 | | It pinches off. | | 3000 liquid bubble |
| 31 | 0:15.5 | | The blob flies right and grows into a Mac window beside the phone. | | 913 interface expand |
| 32 | 0:16.0 | | The black rolls up the window like a blind, revealing Safari with two tabs: Today · AI tutor. | Comes in | 3120 technology slide |
| 33 | 0:16.5 | | A ring fills; the chip grows into a PDF card and lifts off the phone; the Live Activity closes the gap. | Long-presses the chip | 2585 light switch tap |
| 34 | 0:17.0 | | The card travels to the AI tutor tab, which pops a black drop-target highlight. | Drags | 2386 pages of paper moving |
| 35 | 0:17.5 | | The AI tutor page pushes in; the tab selection slides over; the address bar rolls to "echo · AI tutor". | Hovers | 3115 fast swoosh |
| 36 | 0:18.0 | | Drop: the card lands as the thumbnail of the Study hero "Lecture 7 · Expert Systems · 24 pages", which grows out from behind it. | Drops | 1530 paper slide |
| 37 | 0:18.5 | | The camera zooms into the page as it scrolls; the hero morphs into the quiz card "Question 1 of 20 · What does an inference engine do?" | Scrolls | 1468 wind swoosh |
| 38 | 0:19.0 | | Answers A–D slide out from behind the card's edge. | | 1106 page turn chime |
| 39 | 0:19.5 | | Green paints across B, "Applies rules to facts": Correct ✓. | Clicks B | 1113 click + 2870 correct answer |
| 40 | 0:20.0 | | Questions per round: the selection pill slides from 10 to 20. | Clicks 20 | 1113 click + 3124 technology select |
| 41 | 0:20.5 | | The nav button flies down and grows into a black **Start round** button. | Follows it | 1489 air woosh |
| **ORDER** | | | | | |
| 42 | 0:21.0 | | The button becomes one black shape: **Ready ✓** (the check draws). | Clicks, then leaves | 1113 click + 2867 confirmation tone |
| 43 | 0:21.5 | | The shape widens: **Learning 0%**, a bar draws across. | | 2577 interface click |
| 44 | 0:22.0 | | **Learning 100%**. | | 2866 digital tone |
| 45 | 0:22.5 | | The shape stretches into a Mo–Su track; a flame runs the week: **7-day streak**. | | 1348 fire woosh |
| 46 | 0:23.0 | stop | The shape rounds into a circle: **#1 in class ✓**. | | 600 achievement bell |
| **WALL** | | | | | |
| 47 | 0:23.5 | stop | The circle floods the frame past the corners in 0.3 s. | | 1143 deep impact (peak on beat 48) |
| 48 | 0:24.0 | **final hit** | Black holds for one beat. | | (the song's hit) |
| 49 | 0:24.5 | breakdown | The black contracts into a framed print on the real wall footage, iris closed inside the frame. | | 2608 air zoom vacuum |
| 50 | 0:25.0 | build | The same iris opens onto **P10**. | | 1433 lens shutter (covers the music splice) |
| 51 | 0:25.5 | build | The iris closes again. | | 1439 camera closing lens |
| 52 | 0:25.75–0:26.5 | gap | The print's black floods the frame, contracts into the pill, then into the dot. | Glides back to its first-frame spot | 1492 fast whoosh + 2608 vacuum |
| 53 | 0:26.5 | **RETURN** | The letters spring back out of the dot: **echo.** The last frame (0:27.0) matches the first frame. | Rests by the period | 3005 light pop + the beat |

## Camera (screen-studio style; the cursor scales with it)

- **Open:** tight on the wordmark, eases out for the iris, pulls back to frame the 3×3 grid, then zooms into P2 so it lands full-frame on the drop.
- **Glass:** full-frame photo; pushes toward the toolbar for the adjust click and follows the knob while dragging, never showing past the photo's edge.
- **Stage:** frames the lock screen, pulls back to the phone, then to phone + Mac side by side, then zooms into the quiz and follows the page down.
- **Order:** the black shape stays centred; the camera breathes with each morph.
- **Wall:** static on the wall; the floods and the return happen in place.

## How it's built

- `film.html` is the whole film: every style is computed from time in `seek(t)`, with no CSS transitions, timers or state between frames. Motion uses closed-form spring step responses; a value with several targets is the sum of one spring per change.
- **Liquid glass** follows the brief's recipe (per-element copy of the scene behind, distance-field displacement strongest at the rim, three per-channel displacement scales for chromatic edges, rim light) but runs on canvas with bilinear sampling, because Chrome's `feDisplacementMap` sampled nearest-neighbour and gave jagged edges in testing. Glass letters use a canvas distance field per glyph.
- **Goo:** the Dynamic Island uses the brief's blur + alpha threshold with the source composited atop. The glass word uses a smooth union of distance fields instead, because the glass needs a distance field to refract.
- **Iris:** 6 blades around a hexagonal aperture; each blade is its two vertices, both edge extensions and the short arc. On the wall, a closed iris is drawn as the window minus the aperture so it is solid black with no seams.
- **Footage:** re-encoded all-intra (`-g 1`), loaded as a blob URL, each frame awaits `seeked`.
- **Render:** `node tools/render-film.mjs` renders 3-second chunks on 4 parallel headless Chrome workers, 4 subframes per frame over a 180° shutter blended with `tmix`, then joins the chunks and lays `build/mix.wav` under them → `build/echo-launch.mp4`. Delete one chunk in `build/chunks` and re-run to re-render only that part.
- **Sound:** `node tools/mix.mjs` places each effect by its measured peak over `build/music-edit.wav` and normalises to −14 LUFS.

Echo content is taken from your screenshots: CSM 491 / 481 / 497 on Tuesday 1 December, SCB-SF7, "Stay close to your class", quizzes with questions per round, streaks and class rank.
