export type ScheduledJob = {
  name: string;
  /** 5-field cron expression */
  schedule: string;
  job: () => Promise<void>;
};
