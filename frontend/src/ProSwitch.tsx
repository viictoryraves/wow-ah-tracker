import { useI18n } from './i18nContext'

/** An on/off switch for pro mode: the recommendations then come from technical analysis (RSI and volume). */
export function ProSwitch({ pro, onChange }: { pro: boolean; onChange: (pro: boolean) => void }) {
  const { t } = useI18n()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={pro}
      aria-label={t('proMode')}
      title={t('proHint')}
      className="pro-switch"
      onClick={() => onChange(!pro)}
    >
      Pro
    </button>
  )
}
