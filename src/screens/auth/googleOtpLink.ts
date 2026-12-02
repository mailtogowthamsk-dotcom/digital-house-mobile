// Keep the Google credential in memory, outside navigation state.
let pendingLink: { email: string; idToken: string } | undefined;

export function rememberGoogleOtpLink(email: string, idToken: string) {
  pendingLink = { email, idToken };
}

export function getGoogleOtpLink(email: string) {
  return pendingLink?.email === email ? pendingLink : undefined;
}

export function clearGoogleOtpLink(link: typeof pendingLink) {
  if (pendingLink === link) pendingLink = undefined;
}
