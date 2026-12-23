'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const SLOW = 45_000;
/** Asks the server again until the provider's message has arrived. Every 2 seconds at first, then every 10. Says so when it takes long. */
export function Watch({ slow }: { slow?: string }) {
  const router = useRouter(), [late, setLate] = useState(false);
  useEffect(() => {
    const began = Date.now(); let t: ReturnType<typeof setTimeout>;
    const look = () => { router.refresh(); const long = Date.now() - began > SLOW; setLate(long); t = setTimeout(look, long ? 10_000 : 2000); };
    t = setTimeout(look, 2000);
    return () => clearTimeout(t);
  }, [router]);
  return slow ? <p role="status">{late && slow}</p> : null;
}
