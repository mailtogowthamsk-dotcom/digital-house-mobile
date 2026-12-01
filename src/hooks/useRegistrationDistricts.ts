import { useEffect, useState } from "react";
import { getRegistrationDistricts } from "../api/options.api";

export function useRegistrationDistricts() {
  const [districts, setDistricts] = useState<Record<string, string[]>>({});
  const [district, setDistrict] = useState("");
  const [taluk, setTaluk] = useState("");
  const [error, setError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    void getRegistrationDistricts().then(
      (result) => { if (active) setDistricts(result); },
      () => { if (active) setError(true); }
    );
    return () => { active = false; };
  }, [retryCount]);

  const taluks = districts[district] ?? [];

  return {
    district,
    taluk,
    districtOptions: Object.keys(districts).map((name) => ({ label: name, value: name })),
    talukOptions: taluks.map((name) => ({ label: name, value: name })),
    validTaluk: taluks.includes(taluk),
    selectDistrict: (next: string) => {
      if (next === district) return;
      setDistrict(next);
      setTaluk("");
    },
    setTaluk,
    error,
    retry: () => {
      setError(false);
      setRetryCount((count) => count + 1);
    }
  };
}
