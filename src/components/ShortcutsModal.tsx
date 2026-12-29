import { useStudioStore } from '@/store/useStudioStore';
import { TRANSLATIONS } from '@/i18n';
import { StudioDialog } from './StudioDialog';

const SHORTCUT_ROWS = [
  { code: 'Space', descEn: 'Play / Pause (or Record in Self-Paced mode)', descUk: 'Старт / Пауза (або Запис у вільному режимі)' },
  { code: 'M (KeyM)', descEn: 'Start / Stop microphone recording', descUk: 'Старт / Стоп запису мікрофона' },
  { code: 'Backspace', descEn: 'Botched — Retake (while recording: discard take, rewind chapter, restart countdown + record)', descUk: 'Перезапис дубля (під час запису: скасувати без збереження, повернути на початок глави й почати знову)' },
  { code: 'R (KeyR)', descEn: 'Restart current chapter / reset cue', descUk: 'Повторити поточну главу з початку' },
  { code: '↑ / ↓ or [ / ]', descEn: 'Previous / Next chapter', descUk: 'Попередня / Наступна глава' },
  { code: '← / →', descEn: 'Seek ±3 seconds (Video-Synced mode)', descUk: 'Перемотка ±3 секунди (режим відео)' },
  { code: 'L (KeyL)', descEn: 'Toggle chapter loop', descUk: 'Увімкнути / вимкнути повтор глави' },
  { code: 'F (KeyF)', descEn: 'Toggle Zen / wide-text mode', descUk: 'Перемкнути режим Дзен (широкий текст)' },
  { code: '+ / -', descEn: 'Increase / decrease teleprompter font size (±2px)', descUk: 'Збільшити / зменшити шрифт (±2px)' },
];

export function ShortcutsModal() {
  const { shortcutsOpen, setShortcutsOpen, locale } = useStudioStore();
  const t = TRANSLATIONS[locale];

  return (
    <StudioDialog
      open={shortcutsOpen}
      onClose={() => setShortcutsOpen(false)}
      title={t.shortcutsTitle}
      subtitle={t.shortcutsSubtitle}
      closeLabel={t.close}
      footer={
        <button
          type="button"
          className="btn-studio btn-studio-primary"
          onClick={() => setShortcutsOpen(false)}
        >
          {t.close}
        </button>
      }
    >
      <table className="w-full border-collapse text-left text-xs sm:text-sm">
        <caption className="visually-hidden">{t.shortcutsTitle}</caption>
        <thead>
          <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
            <th scope="col" className="py-2 pr-4 font-semibold">
              Key
            </th>
            <th scope="col" className="py-2 font-semibold">
              Action
            </th>
          </tr>
        </thead>
        <tbody>
          {SHORTCUT_ROWS.map((row) => (
            <tr key={row.code} style={{ borderBottom: '1px solid var(--border)' }}>
              <td className="py-2.5 pr-4 whitespace-nowrap">
                <kbd
                  className="rounded border px-2 py-0.5 font-mono text-xs font-bold"
                  style={{
                    background: 'var(--surface-2)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                >
                  {row.code}
                </kbd>
              </td>
              <td className="py-2.5">{locale === 'uk' ? row.descUk : row.descEn}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </StudioDialog>
  );
}
