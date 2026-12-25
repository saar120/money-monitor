export interface SetupDriver {
  open(): Promise<void>;
}
