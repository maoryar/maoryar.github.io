/* Playback: one <audio> element walking the setlist.
 *
 * Emits on itself (EventTarget):
 *   'change'   song, play/pause state, repeat mode or loop changed
 *   'progress' playback position moved
 *   'error'    the current file failed to load
 */
import { assetUrl } from './util.js';
import { defaultTake, findTake } from './takes.js';

export const REPEAT_MODES = [
    { id: 'off', label: 'ללא חזרה', badge: '' },
    { id: 'one', label: 'חזרה על שיר', badge: '1' },
    { id: 'all', label: 'חזרה על הסט', badge: '∞' },
];

/** Play all and next/previous pass over this song. */
const skipped = (song) => song.disabled || !song.audio;

const LOOP_MIN_S = 1;           // the shortest loop

export class Player extends EventTarget {
    constructor(audio, { songs, baseUrl, remixes }) {
        super();
        this.audio = audio;
        this.songs = songs;
        this.baseUrl = baseUrl;
        this.remixes = Array.isArray(remixes) ? remixes : null;  // null = every remix
        this.index = -1;              // loaded song, -1 = none
        this.version = 'original';
        this.choices = new Map();     // song id -> recording id picked by this player
        this.takeId = null;           // the loaded song's recording
        this.repeatIdx = 0;
        this.pendingSeek = null;      // fraction to apply once metadata arrives
        this.loop = null;             // { a, b } seconds: the section played over and over
        this.loopTimer = 0;
        this.dragging = false;        // a loop handle is held: don't jump yet
        this.knownDuration = 0;       // the song's length, kept while another version loads

        const emit = (type) => () => this.dispatchEvent(new Event(type));
        audio.addEventListener('play', () => { this.watchLoop(); this.dispatchEvent(new Event('change')); });
        audio.addEventListener('pause', emit('change'));
        audio.addEventListener('timeupdate', emit('progress'));
        audio.addEventListener('loadedmetadata', () => {
            if (Number.isFinite(audio.duration) && audio.duration > 0) this.knownDuration = audio.duration;
            if (this.pendingSeek != null) {
                audio.currentTime = audio.duration * this.pendingSeek;
                this.pendingSeek = null;
            }
            this.dispatchEvent(new Event('progress'));
        });
        audio.addEventListener('ended', () => this.onEnded());
        audio.addEventListener('error', () => {
            if (this.index >= 0) this.dispatchEvent(new Event('error'));
        });

        this.setupMediaSession();
    }

    /* ---------- state ---------- */

    get song() { return this.songs[this.index] ?? null; }

    /** The next song from `from` in direction `delta` (wrapping around) that
     *  isn't disabled and has a recording, or -1 if there is none. from = -1 means "before the first". */
    nextIndex(from, delta) {
        const n = this.songs.length;
        for (let k = 1; k <= n; k++) {
            const i = (((from + delta * k) % n) + n) % n;
            if (!skipped(this.songs[i])) return i;
        }
        return -1;
    }

    /** True if no song to play comes after song i (the end of the set). */
    isLastEnabled(i) {
        return this.songs.slice(i + 1).every(skipped);
    }
    get playing() { return this.index >= 0 && !this.audio.paused && !this.audio.ended; }
    get repeat() { return REPEAT_MODES[this.repeatIdx]; }

    get progress() {
        const { currentTime, duration } = this.audio;
        const fraction = Number.isFinite(duration) && duration > 0 ? currentTime / duration : 0;
        return { currentTime, duration, fraction };
    }

    /** The recording a song plays: the loaded one, this player's choice, or
     *  the default. */
    takeFor(song) {
        const id = song === this.song ? this.takeId : this.choices.get(song.id);
        return findTake(song, id) ?? defaultTake(song);
    }

    /** The version a song actually plays: the picked one if that recording has
     *  it, else its original. The main recording has the setlist's remixes plus
     *  the song's own; an older one only what it lists itself. */
    versionFor(song, version = this.version, take = this.takeFor(song)) {
        if (version === 'original') return version;
        if (take && !take.main) return take.remixes?.includes(version) ? version : 'original';
        if (!this.remixes) return version;
        return this.remixes.includes(version) || song.remixes?.includes(version) ? version : 'original';
    }

    /** Path of a song's recording in the given version. The main recording's
     *  remixes are remixes/<id>_<version>.mp3; an older one's lie next to it,
     *  takes/<id>_<date>_<version>.mp3. */
    audioPath(song, version = this.version, take = this.takeFor(song)) {
        version = this.versionFor(song, version, take);
        if (version === 'original') return take.audio;
        if (take.main) return `remixes/${song.id}_${version}.mp3`;
        return take.audio.replace(/(\.\w+)$/, `_${version}$1`);
    }

    audioUrl(song, version = this.version) {
        return assetUrl(this.baseUrl, this.audioPath(song, version));
    }

    /** True while the picked version isn't there and the original plays instead. */
    get versionMissing() {
        return !!this.song && this.version !== 'original' && this.versionFor(this.song) === 'original';
    }

    /* ---------- commands ---------- */

    /** Load song i. `standard`: with its default recording, dropping this
     *  player's choice (play all, next and previous play what everyone gets). */
    load(i, { autoplay = false, standard = false } = {}) {
        const song = this.songs[i];
        if (!song?.audio) return;
        if (standard) this.choices.delete(song.id);
        if (standard && i === this.index && this.takeId !== defaultTake(song).id) {
            this.useTake(defaultTake(song).id);
        } else if (i !== this.index) {
            const take = this.takeFor(song);
            this.loop = null;          // a loop belongs to its song
            this.knownDuration = 0;
            this.index = i;
            this.takeId = take.id;
            this.pendingSeek = null;
            this.audio.src = this.audioUrl(song);
            this.updateMediaMetadata();
            this.dispatchEvent(new Event('change'));
        }
        if (autoplay) this.play();
    }

    play() {
        // play() rejects when autoplay is blocked or a newer load interrupts it;
        // neither needs handling, the UI follows the real play/pause events.
        this.audio.play()?.catch(() => {});
    }

    /** Play the set from its first enabled song with a recording. */
    playAll() {
        const first = this.nextIndex(-1, 1);
        if (first >= 0) this.load(first, { autoplay: true, standard: true });
    }

    togglePlayback() {
        if (this.index < 0) return this.playAll();
        if (this.audio.paused) this.play(); else this.audio.pause();
    }

    /** Row play button: same song toggles, another song starts. */
    toggleSong(i) {
        if (i === this.index) this.togglePlayback();
        else this.load(i, { autoplay: true });
    }

    /** Next / previous, skipping disabled songs and those without a recording. A disabled song can still be
     *  played on purpose (its own play button); stepping leaves it. */
    step(delta) {
        if (!this.songs.length) return;
        const next = this.index < 0 ? this.nextIndex(-1, 1) : this.nextIndex(this.index, delta);
        if (next >= 0) this.load(next, { autoplay: true, standard: true });
    }

    /** Seek song i to a 0..1 fraction. Seeking a song that isn't loaded loads
     *  it (without playing) and seeks once its duration is known. */
    seek(i, fraction) {
        if (i !== this.index) {
            this.load(i);
            this.pendingSeek = fraction;
            return;
        }
        const { duration } = this.audio;
        if (Number.isFinite(duration)) this.audio.currentTime = duration * fraction;
        else this.pendingSeek = fraction;
    }

    /** Switch recording version, keeping position and play state. */
    setVersion(version) {
        const before = this.song && this.audioUrl(this.song);
        this.version = version;
        if (this.index < 0 || this.audioUrl(this.song) === before) {   // song lacks it: keep playing
            this.dispatchEvent(new Event('change'));
            return;
        }
        this.reload();
    }

    /** Load the current song's file again (another version or recording),
     *  keeping the relative position and play state. */
    reload() {
        const wasPlaying = this.playing;
        const fraction = this.pendingSeek ?? this.progress.fraction;
        this.audio.src = this.audioUrl(this.song);
        this.pendingSeek = fraction || null;
        if (wasPlaying) this.play();
        this.dispatchEvent(new Event('change'));
    }

    /** This player's choice of recording for song i. Only the loaded song
     *  changes what is heard; another song just remembers it. */
    chooseTake(i, id) {
        const song = this.songs[i];
        if (!findTake(song, id)) return;
        this.choices.set(song.id, id);
        if (i === this.index && id !== this.takeId) this.useTake(id);
        else this.dispatchEvent(new Event('change'));
    }

    /** Switch the loaded song to another recording. Its length differs, so the
     *  loop goes and the position is only roughly the same place. */
    useTake(id) {
        this.takeId = id;
        this.loop = null;
        this.knownDuration = 0;
        this.reload();
    }

    cycleRepeat() {
        this.repeatIdx = (this.repeatIdx + 1) % REPEAT_MODES.length;
        this.dispatchEvent(new Event('change'));
    }

    /* ---------- section loop ----------
       Kept when the version changes (remixes have the original's length),
       cleared when the song changes. */

    /** The song's length; while a version switch loads the new file, the
     *  length already known (remixes have the original's length), so the
     *  timeline and the loop don't blink. */
    get duration() {
        const d = this.audio.duration;
        return Number.isFinite(d) && d > 0 ? d : this.knownDuration;
    }

    /** The position to show: a pending seek (version switch) counts already. */
    get position() {
        return this.pendingSeek != null ? this.pendingSeek * this.duration : this.audio.currentTime;
    }

    /** Start a loop: `length` seconds from the current position, clamped to
     *  the song (near the end it starts earlier so it keeps its length). */
    startLoop(length = 30) {
        const d = this.duration;
        if (this.index < 0 || !d) return;
        const b = Math.min(this.audio.currentTime + length, d);
        this.setLoop(Math.max(0, b - length), b);
    }

    /** Set the loop to a..b seconds. Unless `seek` is false (while a handle
     *  is being dragged), a position outside it moves to its start. */
    setLoop(a, b, { seek = true } = {}) {
        const d = this.duration;
        if (!d) return;
        a = Math.max(0, Math.min(a, d));
        b = Math.max(0, Math.min(b, d));
        if (b - a < LOOP_MIN_S) return;
        this.loop = { a, b };
        const t = this.audio.currentTime;
        if (seek && (t < a || t >= b)) this.audio.currentTime = a;
        this.watchLoop();
        this.dispatchEvent(new Event('change'));
    }

    clearLoop() {
        if (!this.loop) return;
        this.loop = null;
        this.dispatchEvent(new Event('change'));
    }

    /** timeupdate comes only ~4 times a second, so a short timer watches the
     *  loop's end while playing (a late jump would be heard). */
    watchLoop() {
        clearTimeout(this.loopTimer);
        if (!this.loop || this.audio.paused) return;
        const { a, b } = this.loop;
        if (!this.dragging && this.audio.currentTime >= b - 0.02) this.audio.currentTime = a;
        this.loopTimer = setTimeout(() => this.watchLoop(), 40);
    }

    onEnded() {
        if (this.loop) {               // the loop ran to the song's end
            this.audio.currentTime = this.loop.a;
            this.play();
            return;
        }
        const mode = this.repeat.id;
        if (mode === 'one') {
            this.audio.currentTime = 0;
            this.play();
            return;
        }
        if (mode === 'off' && this.isLastEnabled(this.index)) {
            // End of the set: stop and rewind, keep the last song selected.
            this.audio.currentTime = 0;
            this.dispatchEvent(new Event('change'));
            return;
        }
        this.step(1);
    }

    /* ---------- lock screen / headphone controls ---------- */

    setupMediaSession() {
        const ms = navigator.mediaSession;
        if (!ms) return;
        const handlers = {
            play: () => this.play(),
            pause: () => this.audio.pause(),
            previoustrack: () => this.step(-1),
            nexttrack: () => this.step(1),
        };
        for (const [action, handler] of Object.entries(handlers)) {
            try { ms.setActionHandler(action, handler); } catch { /* unsupported action */ }
        }
    }

    updateMediaMetadata() {
        if (!navigator.mediaSession || !window.MediaMetadata || !this.song) return;
        navigator.mediaSession.metadata = new MediaMetadata({
            title: this.song.title,
            artist: 'חוגזי',
            album: 'סטליסט',
        });
    }
}
