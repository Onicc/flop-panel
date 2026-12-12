import { MousePointer2 } from "lucide-react";
import { PageHeader, SectionCard } from "../components/ui";
import { useI18n } from "../i18n";
import { usePreferences } from "../preferences";

export function SettingsPage() {
  const { t } = useI18n();
  const { chartZoom, setChartZoom } = usePreferences();

  return (
    <div className="space-y-6">
      <PageHeader title={t("settings.title")} description={t("settings.description")} />

      <SectionCard title={t("settings.chartsTitle")} subtitle={t("settings.chartsSubtitle")}>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line/50 bg-ink-950/40 px-4 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="rounded-lg border border-line/60 bg-ink-800/60 p-2 text-accent">
              <MousePointer2 className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-medium text-fg">{t("settings.chartZoom")}</div>
              <div className="mt-1 max-w-xl text-xs leading-5 text-muted">
                {t("settings.chartZoomDescription")}
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={chartZoom}
            aria-label={t("settings.chartZoom")}
            onClick={() => setChartZoom(!chartZoom)}
            className={`relative h-6 w-11 shrink-0 rounded-full border transition ${
              chartZoom ? "border-accent/50 bg-accent/30" : "border-line bg-ink-800"
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-fg transition ${
                chartZoom ? "left-[22px]" : "left-0.5"
              }`}
            />
          </button>
        </div>
        <p className="mt-3 text-[11px] text-muted">{t("settings.rangeNote")}</p>
        <p className="mt-1 text-[11px] text-muted">{t("settings.localNote")}</p>
      </SectionCard>
    </div>
  );
}
