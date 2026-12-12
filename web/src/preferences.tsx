import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

interface PreferencesContextValue {
  chartZoom: boolean;
  setChartZoom: (enabled: boolean) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);
const STORAGE_KEY = "flop.chartZoom";

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [chartZoom, setChartZoomState] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  const setChartZoom = (enabled: boolean) => {
    setChartZoomState(enabled);
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
    } catch {
      // ignore storage failures
    }
  };

  useEffect(() => {
    document.documentElement.dataset.chartZoom = chartZoom ? "on" : "off";
  }, [chartZoom]);

  return (
    <PreferencesContext.Provider value={{ chartZoom, setChartZoom }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error("usePreferences must be used inside PreferencesProvider");
  return value;
}
