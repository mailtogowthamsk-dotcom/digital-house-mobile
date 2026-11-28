import { useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { requestRegistrationEmailCode, verifyRegistrationEmailCode } from "../api/auth.api";
import { getAuthErrorMessage } from "../api/client";

export function useRegistrationEmailVerification(email: string) {
  const [codeRequested, setCodeRequested] = useState(false);
  const [code, setCode] = useState("");
  const [verification, setVerification] = useState<{ proof: string; expiresAt: number } | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"send" | "verify" | null>(null);
  const request = useRef<{ cancelled: boolean } | null>(null);

  const reset = () => {
    if (request.current) request.current.cancelled = true;
    request.current = null;
    setCodeRequested(false);
    setCode("");
    setVerification(null);
    setResendAt(0);
    setError(null);
    setBusy(null);
  };

  useEffect(() => () => {
    if (request.current) request.current.cancelled = true;
  }, []);

  useEffect(() => {
    if (resendAt <= Date.now()) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= resendAt) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendAt]);

  useEffect(() => {
    if (!verification) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, verification.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [verification]);

  const send = async () => {
    if (request.current || Date.now() < resendAt) return;
    const current = { cancelled: false };
    request.current = current;
    setBusy("send");
    setError(null);
    try {
      const result = await requestRegistrationEmailCode(email);
      if (current.cancelled) return;
      const sentAt = Date.now();
      setNow(sentAt);
      setResendAt(sentAt + result.retryAfterSeconds * 1000);
      setCodeRequested(true);
      setCode("");
    } catch (failure) {
      if (current.cancelled) return;
      if (isAxiosError<{ retryAfterSeconds?: number }>(failure)) {
        const wait = failure.response?.data?.retryAfterSeconds;
        if (typeof wait === "number" && wait > 0) {
          const checkedAt = Date.now();
          setNow(checkedAt);
          setResendAt(checkedAt + wait * 1000);
          setCodeRequested(true);
        }
      }
      setError(getAuthErrorMessage(failure));
    } finally {
      if (!current.cancelled) {
        request.current = null;
        setBusy(null);
      }
    }
  };

  const verify = async () => {
    if (request.current || code.length !== 6) return;
    const current = { cancelled: false };
    request.current = current;
    setBusy("verify");
    setError(null);
    try {
      const result = await verifyRegistrationEmailCode(email, code);
      if (current.cancelled) return;
      const verifiedAt = Date.now();
      setNow(verifiedAt);
      setVerification({ proof: result.proof, expiresAt: verifiedAt + result.expiresInSeconds * 1000 });
      setCode("");
    } catch (failure) {
      if (!current.cancelled) setError(getAuthErrorMessage(failure));
    } finally {
      if (!current.cancelled) {
        request.current = null;
        setBusy(null);
      }
    }
  };

  return {
    code,
    codeRequested,
    setCode: (value: string) => setCode(value.replace(/\D/g, "").slice(0, 6)),
    verified: Boolean(verification && verification.expiresAt > now),
    getProof: () => verification && verification.expiresAt > Date.now() ? verification.proof : undefined,
    resendSeconds: Math.max(0, Math.ceil((resendAt - now) / 1000)),
    error,
    busy,
    reset,
    send,
    verify
  };
}
