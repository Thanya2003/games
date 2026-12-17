import { useEffect, useState } from 'react';
import { untilMidnight } from '../engine/progress.js';

export default function Countdown() {
  const [text, setText] = useState(untilMidnight);
  useEffect(() => {
    const timer = setInterval(() => setText(untilMidnight()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <time aria-live="off">{text}</time>;
}
