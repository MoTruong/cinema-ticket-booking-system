import { useEffect, useState } from 'react';

/** Seconds left until `deadline` (ms epoch). Every step reads the same deadline, so navigating never resets it. */
export function useCountdown(deadline: number) {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
  return {
    secondsLeft,
    label: `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`,
  };
}
