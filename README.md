# Jazz Stand

Practice jazz tunes in the browser with a band that follows the chords.

Jazz Stand shows a tune as a chord chart or a lead sheet and plays a backing band (bass, piano and drums, with guitar and hand percussion in some styles) generated from the changes, with a metronome. It runs entirely in the browser, works offline and installs as an app.

The repo is the framework only. Your tunes stay on your machine, out of git, and one made-up blues in F ships as an example.

## Features

- Sixteen styles: swing (with an optional two-feel), bebop, ballad, bossa nova, samba, Latin (Afro-Cuban, on a 2-3 clave), mambo, cha-cha, calypso, blues shuffle, funk, rock, straight eighths, jazz waltz (3/4), Latin waltz (3/4 in straight eighths) and jazz in 5 (5/4). Any tune can play in any style that fits its meter, and a section can have its own, such as Latin A sections with a swing bridge.
- Styles are recipes: a short file of rhythm tables or shared parts, so a new style needs no engine changes.
- A band that plays like a live one: a lighter head, a gentle lift through the solos that leaves room for you to solo (the drums never take over, and in bossa the bass and guitar back off), fills at phrase ends, and no two choruses note for note the same.
- Chord chart and lead sheet views, with the bar that's playing highlighted. Click any bar to play from it.
- Loop a section or any run of bars, with an optional speed-up on each pass.
- Transpose the tune, or print it for a B♭, E♭ or F instrument or a tenor or baritone sax (in their own octaves) while the band stays in concert pitch.
- Practice tools: chord tones and a scale that fits for the chord that's playing and the next, as note names, a keyboard, or both; a guide-tone line of 3rds and 7ths under the chords, which the piano can play; trade fours or eights with the drums, play the melody with the band, hide the chords to learn a tune by heart, move the key every chorus.
- A mixer with mute, solo and presets such as "Bass and drums".
- A learn page for every tune: the chord sounding and the next with their notes and scales, the notes they share lined up, plus drills that each practise one skill (every scale and chord of the tune, finding the bars the band plays, naming the chord, the chord that comes next, a transcribed solo phrase by phrase), with a learning hub that keeps your record in the browser.
- Ear and theory practice on its own: intervals, chords up to 13ths and altered dominants, inversions, scales (jazz scales too), key signatures, scale degrees, Roman numerals (on the library's own tunes too), jazz progressions (tritone subs, Coltrane changes), the blues, transposition, note reading, meter and rhythm, and melodic dictation, by ear on the piano or read and spelled on the staff.
- Solo transcriptions, their own list in the library: the head, then a soloist's transcribed solo played as recorded (his timing and dynamics, and a pianist's left hand), then the head again, with the band underneath, or the record's own piano, guitar, bass and drums, every transcribed part that plays printed stacked like an arrangement.
- Import MusicXML files and iReal Pro links.
- Export the backing track as audio (WAV, rendered from the same notes the band plays) or MIDI, at the tempo, key, style and choruses you set.
- Settings are remembered per tune and can be shared as a link.
- Keyboard shortcuts, and a layout that works on phones and tablets.

## Quick start

Needs Node.js 22.12 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:5173, pick "Blues in F (example)" and press Space.

## Adding a tune

Each tune is a folder in `tunes/<id>/` (gitignored). The folder name is the tune's id. Copy the example to start:

```json
{
  "id": "blues-in-f",
  "title": "Blues in F (example)",
  "key": "F",
  "tempo": 120,
  "beatsPerBar": 4,
  "style": "swing",
  "form": [{ "label": "A", "bars": ["F7", "Bb7", "F7", "Cm7 F7", "Bb7", "Bdim7", "F7", "D7", "Gm7", "C7", "F7 D7", "Gm7 C7"] }],
  "arrangement": {
    "intro": { "label": "Intro", "bars": ["Gm7 C7", "Gm7 C7"] },
    "ending": [{ "label": "End", "bars": ["F6"] }]
  }
}
```

- Bars: chords split the bar evenly (`"Em7/A A7"`), a `/` holds the chord for a beat (`"Am7 / / Fmaj7"` changes on beat 4), and `"%"` repeats the last bar. A bar of another length starts with its meter: `"2/4 G7"` is two beats in a 4/4 tune (a record's extra half bar). The band plays the start of its usual bar there, and the chart marks it; in a typed head, start that bar's line with `2/4` too.
- Chord symbols take the usual spellings: `Bø7`, `C°7`, `C-^7`, `G7(b9,b13)`, `G7alt`, `D7sus2`.
- Form and arrangement: `form` holds only the tune's changes, as the iReal or Real Book chart prints them. Everything the band adds goes in `arrangement`: `intro`, `ending`, `solos` (what the solo choruses play: form sections by index, or a vamp of their own), `afterHead` (an interlude played once before the solos), `outHead` (a head played differently on the way out), `styles` (a section's own style by label, `{ "B": "swing" }` for a swing bridge in a Latin tune) and `soloStyle`. A section with `"break": true` stops the band for a solo break.
- Feel: `"feel": { "comp": "sparse", "density": 0.8, "swing": 0.62, "drums": "brushes", "twoFeel": true, "pedal": "E" }` shapes how the band plays in any style. `comp` is sparse, busy or blues comping, `density` 0.5 to 1.5 how busy the band plays, `swing` where the offbeat eighth falls (0.5 straight), `drums` sticks or brushes.
- Key: store every tune in its original concert key (a B♭ part in D is a tune in C). Write minor keys with an `m` (`"Em"`).
- Lead sheet: save `tunes/<id>/head.musicxml` from MuseScore, or type the melody as `head.txt` and run `scripts/musictoolkit text-to-musicxml tunes/<id>/head.txt` (the format is in its `--help`).
- `npm test` checks every chart's chords and style. The full shape is `ChartFile` in [`src/chart/arrangement.ts`](src/chart/arrangement.ts), with the optional fields (`band`, `mix`, `trade`) of `Chart` in [`src/chart/types.ts`](src/chart/types.ts). Charts written the older way, with `intro`, `ending` and `play` marks on form sections, still load.

### Adding a solo transcription

A transcription is a tune folder whose chart has a `transcription` field (`{ "soloist": "Ann Example", "instrument": "piano", "record": "Live at Somewhere", "year": 1958 }`); the library lists it under Solo transcriptions at `/solo/<id>`. Its chart's `form` is the head and `arrangement.solos` the solo choruses (the whole solo plays as one middle chorus), and its `head.musicxml` holds the head and the transcribed solo as they should be read (a pianist's left hand on a second staff, voice 5). When the soloist's own head is transcribed too, the form is the in-head and `arrangement.outHead` the out-head (`afterHead` takes a pickup bar between head and solo). A horn soloist (`"instrument": "tenor saxophone"`, trumpet, alto sax) is one line with no left hand; the page opens printed for the soloist's part (a tenor solo in the tenor's written pitch) and remembers an instrument picked there for that solo alone.

How the solo sounds comes from `tunes/<id>/performance.json`, every note as played:

```json
{ "level": 81.7, "dbPerVelocity": 0.356, "span": [34, 130],
  "notes": [{ "bar": 35, "beat": 0.023, "length": 0.62, "midi": 74, "vel": 85, "hand": "rh" }] }
```

`bar` is the printed lead-sheet measure, `beat` the onset in beats from its downbeat (fractional, below 0 for a note pushed ahead of the barline), `vel` a MIDI velocity and `hand` `"rh"` (the printed line) or `"lh"` (a pianist's left hand, which comps in place of the band's piano). `level` is the velocity that plays at the melody's level and `dbPerVelocity` the level change per step; an optional `hands` calibrates each hand against the record (`scale` widens its dynamics around a `pivot` velocity, `db` moves it). Bars inside `span` play these notes; the rest play the lead sheet. Timing is in beats, so the solo stays with the band at any tempo.

The record's own rhythm section can come along, transcribed onto the same beats, in two optional lists:

```json
  "bass": [{ "bar": 35, "beat": -0.04, "length": 0.95, "midi": 41, "vel": 96 }],
  "drums": [{ "bar": 35, "beat": 1.02, "drum": "brushTap", "vel": 60 }]
```

With Band on "The record's" (the default, shown only when the file has them), each list plays in `span` bars in place of the band's bass or drums; a missing list leaves the band's part. `drum` is one of the kit's sounds (`brush`, a sweep; `brushTap`, a stroke; `pedal`, the hi-hat foot; `kick`, `snare`, `rim`, `hat`, `ride`, `bell`, `crash`, `tomHigh`, `tomLow`), `vel / 127` is the sampler's velocity, the scale the band's own notes use, and an optional `db` moves a hit's level past what the velocity reaches. An optional `"rests": { "drums": [1, 2, 3] }` lists printed measures where the record's part is silent (measured from its stem by the build): with Band on "The record's" the band's own part sits out there too, for a drummer who comes in after a rubato intro.

You can also import a tune with "Import a tune" under Your tunes in the library: an uncompressed MusicXML file (chosen or dropped), or an `irealb://` link (a playlist adds every song). Imported tunes are kept in your browser.

## Adding a style

Each style is a recipe file in `src/styles/recipes/`, and every file there shows up in the Style menu. Copy [`src/styles/template.ts`](src/styles/template.ts) to `src/styles/recipes/<id>.ts` and change its `id` and `name`. A recipe sets:

- `band`: the parts that play (`bass`, `piano`, `guitar`, `drums`), with `mix` levels in dB for the balance inside the band, `level` in dB so the style plays about as loud as the others, and `bass: "electric"` for the electric bass.
- `meters`: the beats per bar it plays (4 unless given).
- `moment`: how each bar's time is worked out, `straightEighths()` or `swung()` from `src/styles/parts/moments.ts`.
- `parts`: what plays each bar. The pattern parts in `src/styles/parts/pattern.ts` take tables: bass figures by chord role (root, 5th, a half step into the next chord), comping grooves as two bars of eighth or sixteenth slots, and drum grooves as a velocity per slot for each sound, the hand percussion included, plus fills and a level per sound. For a band that improvises, use the parts the original styles are made of, in `src/styles/parts/` (walking bass, swing piano, clave parts).
- `ending`: what the last bar plays, such as `chordsOnBeats()`.

Every style answers the chart's `feel` (density, comping, swing, brushes) without code of its own. Then:

```bash
STYLE=<id> npm run style-report
npm test
```

`style-report` prints a bar of each section from the head and a solo chorus, every part on a grid of eighths (`CHART=<id>` picks a test chart or one of your tunes). `npm test` plays every style over the test charts and checks its notes stay in each instrument's range at a usable level; `npx vitest run src/styles/snapshot.test.ts -u` records the new style's notes so later changes to shared parts show up. Balance its `mix` by ear against a record.

## Using it

The library is one page: the tunes you opened last, then every tune, the solo transcriptions and your imported tunes, each A to Z with its style, key and tempo. Start typing anywhere on it to search titles, styles and soloists (accents are ignored), or pick a style; Enter opens the first match, and Up and Down move through the lists.

On a tune, the player bar at the bottom has Play, the progress line, tempo, Loop, Metronome, Mute and More. More groups the rest; Practice and Mix start closed, and a closed group says what in it is changed:

| Group | Settings |
| --- | --- |
| Band | Style, groove (varied or steady), bass in two on the heads (on by default for a swing standard below 190 BPM, off for a blues) |
| Key | Transpose, instrument, key change each chorus |
| Form | Choruses (a number, until you pause, or until you end it), count-in (auto, none, one or two bars), intro and ending |
| Practice | Trading, melody, chords shown, speed up, what prints under the chords (scale names, or guide tones, shown or also played), chord tones and scales (keyboard and names, note names, or keyboard) |
| Mix | Metronome beats, volume, mute and solo per part, ready-made part mixes |
| Export | Audio (WAV) or MIDI of the run as set, with its count-in, trading and mixer; a loop as four passes |

A solo transcription adds a Solo group: what the lead plays (head and solo, solo only, head only, off), timing and dynamics as played or as written and even, the soloist's left hand or the band's piano under the solo, and the record's own bass and drums or the band's (when the transcription has them). Slowed down with the tempo control, the player bar says how far ("80% of the record"). Its choruses are fixed (head, solo, head).

Keyboard shortcuts (press `?` on a tune for the full list):

| Key | Action |
| --- | --- |
| Space | Play, or pause and keep the place |
| Home or 0 | Back to the start |
| Left, Right | A bar back or on (Shift: a section) |
| `-`, `=` | Slower, faster |
| `[`, `]` | Key down or up a half step |
| L, C, M | Loop, metronome, mute |
| V | Chord chart or lead sheet |
| H | Hide or show the chords |
| Esc | Stop looping |

To loop any run of bars, click the first bar and Shift-click the last (on a touch screen, press and hold the last bar). Clicking a rehearsal letter plays that section on a loop.

The site has two sections, Play and Learn, with a switch at the top right of every page. On a tune it opens the same tune in the other section. Learn on a tune opens its learn page: the same band and settings, with a side panel and the drills below it. The panel shows the chord sounding and the next as rows of note names in pitch order, the chord's notes on blue tiles and the rest of each scale on grey ones, so a note both chords share sits in the same column; Chord tones in More shows them as note names, a keyboard, or the keyboard over the names, on this panel and on the tune page's strip alike. A drill changes the page only while it runs, and never the tune's settings.

| Drill | What you do |
| --- | --- |
| Scales | Each scale in the tune, one at a time over its chord; mark each learned |
| Chord tones | Each chord of the tune, one at a time; mark each learned |
| Phrase by phrase | A transcription's solo two or four bars at a time: listen, echo it in turns with the soloist, then play it alone |
| Where are we? | The band plays four bars with the place hidden; click the bar they start on |
| Name the chord | The band repeats a bar with its chord hidden; say what kind of chord it is |
| What comes next? | The band plays up to a change with the chords hidden; choose the chord that comes |

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server at http://localhost:5173 |
| `npm test` | Unit tests, including a check of every chart |
| `npm run build` | Type-check and build the static site into `dist/`, with the offline service worker and Vercel's rewrites (`vercel.json`) |
| `npm run style-report` | Prints a style's parts as text grids (`STYLE=<id>`, optional `CHART=<id>`) |

For now the site offers only the swing, ballad and bossa styles, and no solo transcriptions: the other styles and the tunes that use them are archived in `src/archive.ts` (add a style back there), and `JAZZ_STAND_ARCHIVE=1 npm run dev` or `npm run build` shows everything for that run.

The scripts in `scripts/` rebuild the samples and measure the site. The Python ones need ffmpeg and numpy.

| Script | What it does |
| --- | --- |
| `fetch_drum_samples.py` | Downloads the drum kit into `assets/samples/drums/` (already committed) |
| `fetch_percussion.py` | Adds the hand percussion (congas, shaker, cowbell, guiro, claves) to the drum kit (already committed) |
| `fetch_electric_bass.py` | Downloads the electric bass into `assets/samples/ebass/` (already committed) |
| `fetch_piano_layers.py` | Downloads the piano at six dynamics into `assets/samples/piano/` (already committed) |
| `make_sprites.py` | Rebuilds `public/samples/` and `src/audio/sprites.json` from `assets/samples/` |
| `musictoolkit` | Runs the music toolkit from `music-toolkit/` without installing it (below) |
| `record-site.js` | Records what the site plays, for `analyze-profile` and `analyze-timeline` (run in the page on the dev server) |
| `record-fast.js` | The same take rendered offline, about 20 times faster than real time, into the same files |
| `check-fast-recording.js`, `compare_takes.py` | Check that a fast take matches a real-time one (notes handed to the instruments, samples, analyzer output) |
| `trace-web-audio.js` | Logs every Web Audio call a page makes (nodes, starts, automation, connections, with the audio clock), to compare two takes as text |
| `mix-meter.js` | Measures the site's band balance from the browser console |

Measuring recordings, typing heads and transcribing solos use the [music toolkit](https://github.com/zayndamji/music-toolkit), a submodule at `music-toolkit/` (`git submodule update --init` in a clone). `scripts/musictoolkit --help` lists its commands; the analysis and notation ones need only ffmpeg and numpy, and the transcription ones its own environment (its README, Install). A solo transcription is built with `scripts/musictoolkit build-transcription tunes/<id>`, and the toolkit's README has the steps from the record to `transcription.json`.


## How it works

- The timeline lays a chart out in playing order: count-in, intro, choruses, ending.
- A style turns the timeline into notes for the tempo and feel. Each is a recipe: a moment that times the bar, then parts (bass, comping, drums) that play it in turn and share what they played. The original seven are modelled on measured reference recordings.
- The piano plays rootless voicings and the guitar real guitar grips over its thumb, each voice-led from the last and sharing the tensions the next chord asks for. The swing piano comps by the rules Wynton Kelly comps by (bars in two-bar units, the barline marked, a fresh figure of his each bar, his up-tempo bars from Mobley's Remember at faster tempos, a quick pair of chords played as a light pickup into a full one; a standard's head and out-head in two with the drums down, as on Bye Bye Blackbird, Autumn Leaves and Remember), the bossa bass, guitar and piano play after the Getz/Gilberto Ipanema record (half-note bass, Gilberto's guitar rhythms, a sparse piano behind the soloists, the drums settling back for the out-head as on So Danco Samba) and, on a tune without a guitar, after Henderson's Blue Bossa (Warren's bass, Tyner's comping, La Roca's cymbal), and the ballad bass stays in two through the head and out-head as on Garner's Misty and Morgan's I Remember Clifford, while the ballad piano comps on the beats as Kelly does there (1 and 3 nearly every bar, the rest changing, each chord ringing into the next); its samples have six velocity layers, and a released key damps and rings briefly as on a real piano.
- The player schedules everything on the Tone.js clock in beats, so tempo, key and style changes apply while playing.
- The lead sheet is MusicXML rendered by OpenSheetMusicDisplay and transposed with the chart.
- A transcription's solo plays from its performance file, note by note at the beats and velocities it was played with, through the piano samples (a horn through its own samples where the site has them, loaded only on that page: a tenor sax so far); the record itself is never played or shipped.
- There is no server. Everything, including the audio, runs in the browser.

## Project layout

| Path | What it is |
| --- | --- |
| `src/chart/` | Chart types, chord parsing, transposing, scales |
| `src/charts/` | Loading charts and lead sheets, and the chart checks |
| `src/import/` | MusicXML and iReal Pro importers |
| `src/engine/` | Timeline, voicings, playback schedule |
| `src/styles/` | The backing styles: recipes (`recipes/`), the parts they are made of (`parts/`), and the template |
| `src/audio/` | Tone.js playback, instruments, mixer |
| `src/pages/`, `src/components/` | The library, the tune page, learn page and hub, chart, lead sheet and player bar |
| `src/learn/` | The learn page's chord panel and drills, and the record they keep |
| `src/pwa/` | The offline service worker |
| `src/fixtures/` | Made-up charts for the tests |
| `public/samples/` | One MP3 per instrument, the only audio the site loads |
| `assets/` | Source samples and their licenses (not shipped) |
| `scripts/` | Sample and site measurement tools, and the toolkit launcher |
| `music-toolkit/` | [music-toolkit](https://github.com/zayndamji/music-toolkit), the analysis, notation and transcription tools (stems, beat grids, note models, the build), as a git submodule: clone with `git clone --recursive`, or run `git submodule update --init` in a clone |
| `examples/` | The made-up example chart |
| `tunes/` | Your tunes (not in git) |

## Credits

- [Tone.js](https://github.com/Tonejs/Tone.js) (MIT): audio clock, sampler, synthesized drums
- [tonal](https://github.com/tonaljs/tonal) (MIT): chord and scale theory
- [OpenSheetMusicDisplay](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay) (BSD-3-Clause): lead sheet rendering, using VexFlow (MIT)
- [React](https://github.com/facebook/react) (MIT), [Vite](https://github.com/vitejs/vite) and [Vitest](https://github.com/vitest-dev/vitest) (MIT), [TypeScript](https://github.com/microsoft/TypeScript) (Apache-2.0)
- [Salamander Grand Piano](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm (CC BY 3.0): piano samples, six velocity layers from Jan Forst's MP3 renderings ([samples-piano-mp3](https://github.com/darosh/samples-piano-mp3))
- Fluid R3 GM SoundFont by Frank Wen (MIT): bass samples, rendered to MP3 by Benjamin Gleitzman in [midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) (renderings CC BY 3.0)
- [FreePats Spanish Classical Guitar](https://github.com/freepats/spanish-classical-guitar) by roberto@zenvoid.org (CC0): nylon guitar samples
- [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums) by Versilian Studios and Karoryfer Samples (CC0): drum samples
- [Versilian Community Sample Library](https://github.com/sgossner/VCSL) by Versilian Studios (CC0): congas, shaker, cowbell, guiro, claves and the tenor saxophone
- "Cona(A)-Slap" by [Sassaby](https://freesound.org/people/Sassaby/sounds/512065/) on Freesound (CC0): conga slap
- [Pastabass](https://github.com/sfzinstruments/karoryfer.pastabass) by Karoryfer Samples (CC0): electric bass samples
- Brushes are synthesized in `src/audio/drumkit.ts`
