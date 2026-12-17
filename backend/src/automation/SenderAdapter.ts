export type SendStepCode =
  | 'VALIDATE_URL'
  | 'CHECK_SESSION'
  | 'OPEN_DM'
  | 'SEND_VIDEO'
  | 'CONFIRM'
  | 'DONE'
  | 'ERROR';

export interface StepEvent {
  step: SendStepCode;
  message: string;
  timestamp: string;
}

export interface SendVideoParams {
  username: string;
  videoUrl: string;
  storageStateJson?: string | null;
  captureScreenshotOnSuccess?: boolean;
  onStep?: (event: StepEvent) => void;
}

export interface SendVideoResult {
  success: boolean;
  durationMs: number;
  errorMessage?: string;
  screenshotPath?: string | null;
  sessionIssue?: 'EXPIRED' | 'NEEDS_ACTION';
}

export interface VerifySessionResult {
  valid: boolean;
  status: 'CONNECTED' | 'EXPIRED' | 'NEEDS_ACTION';
  message: string;
  screenshotPath?: string | null;
}

export class SessionExpiredError extends Error {
  public readonly screenshotPath: string | null;
  constructor(message: string, screenshotPath: string | null = null) {
    super(message);
    this.name = 'SessionExpiredError';
    this.screenshotPath = screenshotPath;
  }
}

export class CaptchaOrCheckpointError extends Error {
  public readonly screenshotPath: string | null;
  constructor(message: string, screenshotPath: string | null = null) {
    super(message);
    this.name = 'CaptchaOrCheckpointError';
    this.screenshotPath = screenshotPath;
  }
}

export interface SenderAdapter {
  readonly mode: 'MOCK' | 'REAL';
  verifySession(storageStateJson?: string | null): Promise<VerifySessionResult>;
  sendVideo(params: SendVideoParams): Promise<SendVideoResult>;
  cleanup(): Promise<void>;
}
