export type AnalyticsEventData = Record<string, string | number | boolean>;

export interface UmamiWindow {
  umami?: {
    track?: (name: string, data?: AnalyticsEventData) => void;
  };
}

declare global {
  interface Window {
    umami?: {
      track?: (name: string, data?: AnalyticsEventData) => void;
    };
  }
}

export function trackEvent(
  eventName: string,
  data?: AnalyticsEventData,
  targetWindow?: UmamiWindow
): void {
  const win =
    targetWindow ?? (typeof window !== "undefined" ? (window as UmamiWindow) : undefined);
  try {
    win?.umami?.track?.(eventName, data);
  } catch {
    // Bỏ qua nếu script Umami chưa nạp hoặc bị trình chặn quảng cáo chặn.
  }
}
