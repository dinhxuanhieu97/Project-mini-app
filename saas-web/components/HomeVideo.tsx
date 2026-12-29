'use client';

import { useEffect, useRef, useState } from 'react';
import type { Dictionary } from '../content/i18n';
import type { Locale } from '../content/i18n/locales';
import { wideShot } from '../content/shot-url';
import { videoPath, videoStepAt } from '../content/video-steps';

export function HomeVideo({ locale, text }: { locale: Locale; text: Dictionary['video'] }) {
  const movie = videoPath(locale);
  const player = useRef<HTMLVideoElement>(null);
  const [available, setAvailable] = useState(process.env.NEXT_PUBLIC_HOME_VIDEO === 'true');
  const [current, setCurrent] = useState(0);
  const step = text.steps[current]!;

  useEffect(() => {
    const video = player.current;
    if (!video || !available) return;
    // Chờ biết tùy chọn trước khi bật autoplay, kể cả khi HTML đã tải trước JS.
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const respectMotion = () => {
      video.autoplay = !motion.matches;
      // Không tự chạy thì hiện thanh phát của trình duyệt để vẫn xem được.
      video.controls = motion.matches;
      if (motion.matches) video.pause();
      else void video.play().catch(() => (video.controls = true));
    };
    respectMotion();
    motion.addEventListener('change', respectMotion);
    return () => motion.removeEventListener('change', respectMotion);
  }, [available]);

  return (
    <figure className="home-film">
      <div className="home-window">
        <div className="home-window__bar">{text.bar}</div>
        {available ? (
          <video
            ref={player}
            width={1280}
            height={800}
            muted loop playsInline preload="metadata"
            poster={`${movie}.webp`}
            aria-label={text.label}
            onTimeUpdate={(e) => setCurrent(videoStepAt(e.currentTarget.currentTime))}
            onError={(event) => {
              // Lỗi nguồn WebM riêng lẻ vẫn cho trình duyệt thử MP4.
              if (event.target === event.currentTarget || event.target === event.currentTarget.lastElementChild) setAvailable(false);
            }}
          >
            <source src={`${movie}.webm`} type="video/webm" />
            <source src={`${movie}.mp4`} type="video/mp4" />
          </video>
        ) : (
          <img src={wideShot('builder', locale)} alt={text.alt} width={1280} height={800} fetchPriority="high" />
        )}
      </div>
      <figcaption>
        <strong>{available ? step.title : text.title}</strong>
        {available ? step.body : text.body}
      </figcaption>
    </figure>
  );
}
