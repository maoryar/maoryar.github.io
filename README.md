# maoryar.github.io
just my website. because I can...

**www.maoryaron.com**, served by GitHub Pages straight from the `main` branch: plain
HTML, CSS and ES modules, no build step. Mostly rehearsal setlists for the bands:
recordings, chord charts, lyrics, BPM, chart marks, and a manager mode for the song
order.

Everything in this repo is public and published, so it never holds passwords,
keys or account details. The backend (chart marks and setlist edits) lives in the
private `setlist-marks-backend` repo.

## Layout

```
index.html                    landing page
hugzi/index.html              Choogzi band page: photo gallery, videos, contact
hugzi/setlist.html            Choogzi setlist          -> data/setlist.json
mishmeret/setlist.html        Mishmeret Layla setlist  -> data/mishmeret_setlist.json
hugzi-old/setlist.html        archived Choogzi setlist -> data/hugzi_old_setlist.json
taarucha/setlist.html         parents' showcase setlist -> data/taarucha_setlist.json
data/                         setlist JSON files
archive/                      backups, not served by any page
assets/
  base.css                    shared tokens, reset, header, footer, round buttons
  home.css, home.js           band page styles + gallery/lightbox
  setlist.css                 setlist styles
  setlist/
    shell.js                  the setlist page markup, shared by every setlist page
    main.js                   entry: builds the page, loads the JSON, applies manager edits
    player.js                 playback (versions, repeat, seek, lock screen), skips disabled songs
    timeline.js               the mini player's timeline (tap/drag to seek) and section loop (30 s, two handles)
    viewer.js                 the full-screen viewer dialog: open/close, prev/next, swipe;
                              docks the mini player (always shown) inside it while open
    wakelock.js               keeps the screen on while a setlist page is visible
    panels.js                 the three viewer panels: BPM, chart (fit to width, own zoom,
                              optional lyrics column beside it), lyrics
    util.js                   small helpers
    api.js                    backend address: test stage on http (local), production on https
    manager.js                the manager password prompt (band marks and setlist editing)
    order.js                  manager edits (order, BPM, disabled songs, default recordings) applied over the JSON
    takes.js                  several recordings per song: dates, default, the list to choose from
    usage.js                  anonymous usage counts (see "Usage counts")
    editor.js                 setlist edit mode: drag to reorder, change BPM, swipe to disable
                              (a disabled song is hidden from the list, shown only here)
    marks/                    drawing on charts: Mine (this device) and Band (shared) layers
      marks.js                toolbar and input; only a Pencil or mouse draws, fingers scroll
      ink.js                  stored mark data -> Fabric objects; eraser hit test
      store.js                localStorage, band API, offline outbox
  vendor/                     Fabric.js, perfect-freehand, SortableJS, copied from npm (MIT)
```

Each `*/setlist.html` is ~15 lines that only declare its band on `<body>`; all
behavior is shared in `assets/setlist/`. The page is Hebrew (RTL), but controls are
laid out left to right: play on the left, song tools on the right.

## Where things come from

| What | Where | Who changes it |
|---|---|---|
| The songs of a setlist: ids, titles, file paths, default BPM | `data/*.json` in this repo | a commit |
| Recordings, remixes, charts, lyrics | S3 bucket `maoryaron-webpage-storage`, under the JSON's `baseUrl` | an upload |
| Song order, BPM changes, disabled songs, default recordings | the backend, per band | the manager, on the page |
| Band chart marks | the backend, per band + song + chart | anyone with the manager password, on the page |
| "Mine" chart marks | the device's browser storage | the device |
| Usage counts | the backend (kept a year) | sent by the pages |

Manager edits sit **on top of** the JSON. Two consequences:
- A BPM the manager changed on the page wins over the JSON. Changing that song's
  `bpm` in the JSON has no visible effect until the manager resets it.
- A new song in the JSON appears at the end of the manager's order. Removing a
  song from the JSON removes it from the page, whatever the manager saved.

## Usage counts

The setlist pages count, anonymously, what is opened and played: page view, chart
or lyrics opened, a recording or remix played, drawing on a chart (once per chart
per session). No cookies, no third party, no names and no IP addresses: each
browser keeps a random id in `localStorage` (`usage:device`), and an event carries
only that id, the band, the song, the time, a coarse device class (iPhone, iPad,
Mac, Android, other; worked out on the device, the user agent itself is not sent)
and whether the page runs as a Home Screen app. Events are sent to the site's own
backend in the background, queued while offline, and any failure is silent, so
the page never waits for it. Automated browsers are not counted. Clearing the
site's data gives the browser a new id.

## Updating songs

### A song's fields

```json
{
  "id": "chatul-mifletzet",
  "title": "חתול מפלצת",
  "audio": "chatul_mifletzet.mp3",
  "audioDate": "2026-11-24",
  "audioLabel": "חזרה 7",
  "takes": [
    { "id": "2026-11-10", "date": "2026-11-10", "label": "חזרה 5",
      "audio": "takes/chatul-mifletzet_2026-11-10.mp3", "remixes": ["novocals", "bassboost"] }
  ],
  "chart": "charts/chatul-mifletzet.png",
  "lyrics": "lyrics/chatul-mifletzet.txt",
  "bpm": 120,
  "chartRev": "2"
}
```

- `id`: lowercase latin, words joined by `-`. **Never change an existing id**: the
  manager's order and BPMs, disabled songs, chart marks and `#song-<id>` links
  all hang on it. It also names the remixes.
- `audio`, `chart`, `lyrics`: paths under the JSON's `baseUrl`. Use `null` for a
  missing one; its button shows disabled. Without `audio` the song can't be
  played, and play all / next / previous skip it.
- `audioDate` (`YYYY-MM-DD`, the day it was recorded, not uploaded) and `audioLabel`
  (a short note): optional, for the main recording. Unknown date: leave it out, and
  the row shows no date.
- `takes`: optional older recordings, see "Several recordings of a song".
- `bpm`: the default tempo (the manager can override it on the page).
- `remixes` (top level of the JSON, next to `baseUrl`): optional list of the remix
  versions this setlist has, e.g. `["bassboost"]`. The version picker then offers
  only the original and those. Without it, all five are offered.
- `remixes` on a song (only with the top-level list): extra versions that song has,
  e.g. `["novocals"]`. The picker offers them too; a song without the picked version
  plays its original.
- `chartRev`: optional. Chart marks are stored per chart path; when a chart image is
  replaced **under the same name**, raise `chartRev` so its marks start clean. Leave
  it alone for a small correction that the existing marks still fit.

### Several recordings of a song

`audio` is the song's main recording; `takes` lists older ones (we keep two). The row
shows the date of the recording it plays; with several it opens a list to choose from,
also in the mini player while a chart or lyrics are open.

- **The default**, what everyone gets and what play all / next / previous play: the
  main recording, unless the manager picked another in edit mode. The pick is saved in
  the backend (`takes: {song id: recording id}`); if that recording is gone from the
  JSON, the main one is the default again.
- **A player's own choice** is for that page only, never saved. The song's own play
  button plays it; play all / next / previous go back to the default.
- A recording's `id` is its date (`audioId` can set another for the main one). It must
  stay the same when the recording moves from `audio` to `takes`: the manager's pick
  points to it.
- `remixes` on an older recording lists the versions it has, as
  `takes/<id>_<date>_<version>.mp3`. A version it lacks plays its original, and the
  player says so. The main recording's remixes stay `remixes/<id>_<version>.mp3`.
- Switching recordings clears the loop and keeps the position only roughly.
- When its key differs from the chart, say it in the label.

A new recording: copy the main file and its remixes to `takes/`, move its details into
`takes`, drop entries beyond two (not one the manager picked), then replace the main file
and set the new `audioDate`. Pages opened before this feature ignore the extra fields.

### Files in S3

The JSON's `baseUrl` decides the folder: Choogzi (both pages) uses
`choogzi_setlist/`, Mishmeret Layla `choogzi_setlist/mishmeret/`, the parents'
showcase `choogzi_setlist/taarucha/`.

| File | Key under the folder | Content-Type |
|---|---|---|
| recording | as in `audio`, e.g. `chatul_mifletzet.mp3` | `audio/mpeg` |
| remix | `remixes/<id>_<version>.mp3`, version one of `novocals`, `bassboost`, `keysboost`, `guitarboost`, `drumsboost` | `audio/mpeg` |
| older recording, its remixes | `takes/<id>_<date>.mp3`, `takes/<id>_<date>_<version>.mp3` | `audio/mpeg` |
| chart | as in `chart`, e.g. `charts/<id>.png` | `image/png` |
| lyrics | as in `lyrics`, e.g. `lyrics/<id>.txt`, UTF-8 | `text/plain; charset=utf-8` |

Upload with `Cache-Control: no-cache` so a replaced file shows up at once. The
bucket is publicly readable, so anything uploaded there is public.

**Charts** are PNGs shown as a plain image. From a one-page A4 PDF:

```
pdftoppm -png -r 200 -singlefile "Song.pdf" charts/<id>
```

That gives 1653 × 2339, like the existing charts. Look at the result before
uploading (Hebrew fonts can render wrong).

A chart of several pages is still one PNG: render every page the same way
(`pdftoppm -png -r 200 "Song.pdf" <dir>/p`) and stack them top to bottom, e.g.
`ffmpeg -i <dir>/p-1.png -i <dir>/p-2.png -filter_complex vstack=inputs=2 charts/<id>.png`
(two A4 pages: 1653 × 4678). The viewer fits a chart to the screen's width and
scrolls down to the rest. It has its own zoom (pinch with two fingers, or the
−/100%/+ buttons; the smallest zoom fits one whole A4 page, counted from the
height) that scales the image and the marks layer together, so drawing works at
any zoom; marks are stored in chart units. The zoom level is kept per device.

**Lyrics beside the chart**: on a big screen (iPad, Mac; not a phone) the chart's top
bar has a "מילים" button for songs that have lyrics. It opens a narrow column on the
right, as wide as the song's longest line needs (up to 27% of the screen), that scrolls
on its own. A chart zoomed out to a whole page usually keeps its size; one that fills
the width gets narrower. The choice is kept per device, separately for landscape and portrait.

**Remixes** are optional per song; a missing one shows an error in the player only
when someone picks that version.

### Steps for a new song

1. Upload its files to S3 (table above).
2. Add the song to the right `data/*.json`.
3. Test locally (below), then deploy (below).
4. If the manager has saved an order, the song appears at the end; the manager
   drags it into place on the page.

### Adding a setlist page

Copy any `*/setlist.html` into a new folder and change the attributes on `<body>`
(and the `<title>`):

```html
<body data-band="Band name" data-setlist="../data/<band>_setlist.json" data-home="index.html">
```

`data-home` is optional; without it the page has no back arrow. The folder name is
the band's id for chart marks and setlist edits, so the backend must know it: add it
to `BANDS` in the backend and deploy that first.

## Testing locally

```
python3 -m http.server 8000
```

then open http://localhost:8000/hugzi/setlist.html. Opening the file directly
(`file://`) can't load the JSON. Pages served over plain http use the backend's
**test** stage, so nothing done locally touches the live marks or setlist edits.

To test on an iPad, serve on the Wi-Fi (`--bind 0.0.0.0`) and open
`http://<the Mac's IP>:8000/...`. Serve a copy without any private, git-ignored
files: everything in the served folder is readable by the whole network.
Apple Pencil input can only be checked on the iPad itself.

## Deploying

Push to `main`; GitHub Pages publishes within about a minute. There is no other
step for the site.

1. Test locally (above), on the iPad too if the change touches drawing or touch.
2. Push to `main`.
3. Check the live page, e.g. that a changed file is served:
   `curl -s https://www.maoryaron.com/assets/setlist/main.js | head`
4. Open the setlist on the phone or iPad. A Home Screen web app may need closing
   and reopening to pick up new code.

A change that needs a new backend feature: deploy the backend first (see its
README), then push the site.

Third-party libraries in `assets/vendor/` are copied from npm with the version in
the file name. To update one, install the new version with npm, copy the same
`dist` file over, rename it, update the imports, and test.
