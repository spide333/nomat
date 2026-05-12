'use client';
import { useEffect, useRef } from 'react';

declare global {
  interface Window {
    YT?: {
      Player: new (el: HTMLElement, opts: unknown) => YTPlayer;
      PlayerState: { PLAYING: number; ENDED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayer {
  loadVideoById: (opts: { videoId: string; startSeconds: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  destroy: () => void;
}

interface Props {
  videoId: string | null;
  startSeconds: number;
  maxDurationSec: number;
  onPlay?: () => void;
  onEnded?: () => void;
}

const YT_SCRIPT_SRC = 'https://www.youtube.com/iframe_api';

function loadYouTubeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.YT) return Promise.resolve();
  return new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    if (!document.querySelector(`script[src="${YT_SCRIPT_SRC}"]`)) {
      const s = document.createElement('script');
      s.src = YT_SCRIPT_SRC;
      document.head.appendChild(s);
    }
  });
}

export default function YoutubeHiddenPlayer({ videoId, startSeconds, maxDurationSec, onPlay, onEnded }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const stopTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!videoId) return;
    let cancelled = false;
    loadYouTubeApi().then(() => {
      if (cancelled || !containerRef.current || !window.YT) return;
      if (playerRef.current) {
        playerRef.current.loadVideoById({ videoId, startSeconds });
        playerRef.current.playVideo();
        scheduleStop();
        return;
      }
      playerRef.current = new window.YT.Player(containerRef.current, {
        videoId,
        playerVars: { autoplay: 1, controls: 0, start: startSeconds, modestbranding: 1, rel: 0 },
        events: {
          onReady: () => {
            playerRef.current?.playVideo();
            scheduleStop();
          },
          onStateChange: (e: { data: number }) => {
            if (window.YT && e.data === window.YT.PlayerState.PLAYING) onPlay?.();
            if (window.YT && e.data === window.YT.PlayerState.ENDED) onEnded?.();
          },
        },
      });
    });
    function scheduleStop() {
      if (stopTimerRef.current) window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = window.setTimeout(() => {
        playerRef.current?.pauseVideo();
        onEnded?.();
      }, maxDurationSec * 1000);
    }
    return () => {
      cancelled = true;
      if (stopTimerRef.current) window.clearTimeout(stopTimerRef.current);
    };
  }, [videoId, startSeconds, maxDurationSec, onPlay, onEnded]);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'absolute',
        width: 1,
        height: 1,
        opacity: 0,
        pointerEvents: 'none',
        top: -9999,
        left: -9999,
      }}
    />
  );
}
