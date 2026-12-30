import type { SuccessResponse } from './common.js';

export interface AlertSettings {
  enabled: boolean;
  largeChargeThreshold: number;
  unusualSpendingPercent: number;
  monthlySummary: {
    enabled: boolean;
    dayOfMonth: number;
  };
  reportScrapeErrors: boolean;
}

export type UpdateAlertSettingsInput = Partial<Omit<AlertSettings, 'monthlySummary'>> & {
  monthlySummary?: Partial<AlertSettings['monthlySummary']>;
};

export interface TestAlertResponse extends SuccessResponse {
  message: string;
}
