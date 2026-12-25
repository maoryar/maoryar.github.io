/* Several recordings per song.
 *
 * In the setlist JSON the song's `audio` is its main (newest) recording, with
 * optional `audioDate` ("2026-12-19") and `audioLabel`; older ones are listed in
 *   takes: [{ id, date, label, audio, remixes: ["bassboost"] }]
 * A recording's id is what the manager's default points to, so it stays with
 * the recording when it moves from `audio` to `takes` (default id: its date).
 *
 * The default is the manager's pick (`song.pin`, from the backend) if that
 * recording still exists, else the main one. A player's own choice lives in
 * the player (player.js) and is never saved. */
import { el } from './util.js';

const VERSION_NAMES = {
    novocals: 'קריוקי', bassboost: 'בס מוגבר', keysboost: 'קלידים מוגברים',
    guitarboost: 'גיטרה מוגברת', drumsboost: 'תופים מוגברים',
};

/** The song's recordings, newest first; the main one has `main: true`. */
export function takesOf(song) {
    if (!song?.audio) return [];
    const main = {
        id: song.audioId || song.audioDate || 'main',
        date: song.audioDate, label: song.audioLabel, audio: song.audio, main: true,
    };
    const older = (Array.isArray(song.takes) ? song.takes : [])
        .filter((t) => t?.id && t.audio && t.id !== main.id);
    // Stable sort: the main one first among equals, undated ones last.
    return [main, ...older].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

export const mainTake = (song) => takesOf(song).find((t) => t.main) ?? null;
export const findTake = (song, id) => takesOf(song).find((t) => t.id === id) ?? null;

/** What everyone gets: the manager's pick, or the main recording. */
export const defaultTake = (song) => findTake(song, song?.pin) ?? mainTake(song);

const parts = (date) => /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');

/** "19.12", or '' for an unknown date. */
export function shortDate(take) {
    const m = parts(take?.date);
    return m ? `${Number(m[3])}.${Number(m[2])}` : '';
}

/** "19.12.2026", or '' for an unknown date. */
export function fullDate(take) {
    const m = parts(take?.date);
    return m ? `${shortDate(take)}.${m[1]}` : '';
}

/** "אין בס מוגבר" when the picked version falls back to the original. */
export const missingVersion = (version) => `אין ${VERSION_NAMES[version] ?? 'גרסה כזו'}`;

/** The date button of a song: plain text for one recording, a list opener for
 *  several, nothing without a recording or a known date. */
export function takeChip(song, take, onOpen, className = '') {
    const several = takesOf(song).length > 1;
    const text = shortDate(take) || (several ? 'הקלטות' : '');
    if (!text) return null;
    if (!several) {
        return el('span', { class: `take-chip ${className}`.trim(), attrs: { title: `הוקלט ב-${fullDate(take)}` } }, text);
    }
    const label = `הקלטה מ-${fullDate(take) || 'תאריך לא ידוע'} · בחירת הקלטה`;
    return el('button', {
        class: `take-chip several ${className}`.trim(),
        attrs: { type: 'button', title: label, 'aria-label': label, 'aria-haspopup': 'dialog' },
        on: { click: onOpen },
    }, [text, el('span', { class: 'take-caret', attrs: { 'aria-hidden': 'true' } }, '▾')]);
}

/* ---------- the list ----------
   Its own modal dialog: it opens above the page and above the viewer alike. */

let dialog = null;

export function openTakeList(player, i) {
    const song = player.songs[i];
    if (!song) return;
    if (!dialog) {
        dialog = el('dialog', { class: 'take-dialog' });
        dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
        document.body.append(dialog);
    }
    const current = player.takeFor(song);
    const standard = defaultTake(song);
    const { version } = player;

    const items = takesOf(song).map((take) => {
        const chosen = take.id === current.id;
        const lacks = version !== 'original' && player.versionFor(song, version, take) === 'original';
        const note = [take.label, take.id === standard.id && 'ברירת המחדל'].filter(Boolean).join(' · ');
        return el('li', {}, el('button', {
            class: 'take-item',
            attrs: { type: 'button', 'data-take': take.id, 'aria-current': chosen ? 'true' : null },
            on: {
                click: () => {
                    dialog.close();
                    player.chooseTake(player.songs.findIndex((s) => s.id === song.id), take.id);
                },
            },
        }, [
            el('span', { class: 'take-check', attrs: { 'aria-hidden': 'true' } }, chosen ? '✓' : ''),
            el('bdi', { class: 'take-date' }, fullDate(take) || 'ללא תאריך'),
            el('span', { class: 'take-note' }, note),
            lacks ? el('span', { class: 'take-lacks' }, `${missingVersion(version)}, יתנגן המקור`) : null,
        ]));
    });

    dialog.setAttribute('aria-label', `הקלטות של ${song.title}`);
    dialog.replaceChildren(
        el('div', { class: 'take-head' }, [
            el('h2', {}, el('bdi', {}, song.title)),
            el('button', { class: 'take-close', attrs: { type: 'button', 'aria-label': 'סגור' }, on: { click: () => dialog.close() } }, '×'),
        ]),
        el('ul', { class: 'take-list' }, items),
    );
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('[aria-current]')?.focus();
}

export const takeListOpen = () => !!dialog?.open;
