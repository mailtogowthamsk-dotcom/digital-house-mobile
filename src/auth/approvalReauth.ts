/**
 * One-shot copy after a waiting registration session is ended (admin approved
 * or the pending JWT was revoked). Consumed on Landing.
 */

const APPROVED_MESSAGE =
  "Your account was approved. Please sign in with OTP or Google to continue.";

const GENERIC_MESSAGE = "Please sign in with OTP or Google to continue.";

let pendingNotice: { title: string; message: string } | null = null;

export function markApprovalReauthRequired(approved: boolean): void {
  pendingNotice = approved
    ? { title: "Account approved", message: APPROVED_MESSAGE }
    : { title: "Sign in required", message: GENERIC_MESSAGE };
}

export function consumeApprovalReauthNotice() {
  const notice = pendingNotice;
  pendingNotice = null;
  return notice;
}
