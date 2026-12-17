'use client';
import { useEffect, useState } from 'react';
import { fetchSignedIn } from '../lib/signed-in';

/** undefined = đang hỏi (chưa hiện nút để khỏi nhấp nháy). */
export function useSignedIn(): boolean | undefined {
  const [signedIn, setSignedIn] = useState<boolean>();
  useEffect(() => {
    let alive = true;
    void fetchSignedIn().then((v) => alive && setSignedIn(v));
    return () => {
      alive = false;
    };
  }, []);
  return signedIn;
}
