import { useI18n } from '../../i18n/translate';
import { CALIBRATED_JUMP_COUNT } from '../../routing';
import type { JumpTimerStatus } from '../planner-model';

interface JumpTimerPanelProps {
  status: JumpTimerStatus;
  sampleCount: number;
  hotkey: string;
  onMark(): void;
}

export function JumpTimerPanel({ status, sampleCount, hotkey, onMark }: JumpTimerPanelProps) {
  const { t } = useI18n();
  if (sampleCount >= CALIBRATED_JUMP_COUNT) {
    return null;
  }

  return (
    <section class="panel" aria-label={t('jumpTitle')} style={{ gap: 10 }}>
      <div class="panel-head">
        <h2>{t('jumpTitle')}</h2>
        <span class="note">{t('jumpProgress', { count: sampleCount, total: CALIBRATED_JUMP_COUNT })}</span>
      </div>
      <p class="small-note" style={{ margin: 0 }}>
        {status === 'ready'
          ? t('jumpReady', { key: hotkey })
          : status === 'timing'
            ? t('jumpTiming')
            : t('jumpIdle')}
      </p>
      {status === 'ready' && (
        <button class="button outline" onClick={onMark}>
          {t('jumpMark')} · {hotkey}
        </button>
      )}
    </section>
  );
}
