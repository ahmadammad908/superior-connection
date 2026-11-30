"use client";

import { useState, useCallback, useRef } from "react";
import { X, ChevronLeft, ChevronRight, Maximize2, Play } from "lucide-react";
import Image from "next/image";

interface MediaGalleryProps {
  images?: string[];
  video?: string;
}

/* ── Cloudinary URL helpers (client-side) ── */
function addCloudinaryTransform(url: string, transforms: string): string {
  if (!url) return url;
  const uploadRegex = /(\/(?:image|video)\/upload\/)(v\d+\/)/;
  if (uploadRegex.test(url)) {
    return url.replace(uploadRegex, `$1${transforms}/$2`);
  }
  return url;
}
function feedThumbnail(url: string): string {
  return addCloudinaryTransform(url, "w_1080,c_limit,f_auto,q_auto");
}
function fullSizeUrl(url: string): string {
  return addCloudinaryTransform(url, "f_auto,q_auto");
}

export function MediaGallery({ images = [], video }: MediaGalleryProps) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);

  // Touch/swipe support
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  const hasImages = images && images.length > 0;
  const hasVideo = Boolean(video);
  const isSlider = hasImages && images.length > 1;

  const goNext = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      setSlideIndex((prev) => (prev + 1) % images.length);
    },
    [images.length]
  );

  const goPrev = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      setSlideIndex((prev) => (prev - 1 + images.length) % images.length);
    },
    [images.length]
  );

  const goToSlide = useCallback((i: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setSlideIndex(i);
  }, []);

  // Touch handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.touches[0].clientX;
  };
  const handleTouchEnd = () => {
    if (touchStartX.current === null || touchEndX.current === null) return;
    const diff = touchStartX.current - touchEndX.current;
    if (Math.abs(diff) > 40) {
      if (diff > 0) goNext();
      else goPrev();
    }
    touchStartX.current = null;
    touchEndX.current = null;
  };

  // Lightbox navigation
  const lightboxNext = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      setLightboxIndex((prev) =>
        prev !== null ? (prev + 1) % images.length : 0
      );
    },
    [images.length]
  );

  const lightboxPrev = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      setLightboxIndex((prev) =>
        prev !== null ? (prev - 1 + images.length) % images.length : 0
      );
    },
    [images.length]
  );

  const openLightbox = (index: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setLightboxIndex(index);
  };

  if (!hasImages && !hasVideo) return null;

  return (
    <div className="mt-3 space-y-3">
      {/* ─── Slider (2+ images) ─── */}
      {isSlider && (
        <div
          className="relative overflow-hidden rounded-2xl border border-gray-100 bg-gray-950 select-none"
          style={{ aspectRatio: "4/3", maxHeight: 480 }}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          {/* Slides */}
          <div
            className="flex h-full transition-transform duration-300 ease-in-out"
            style={{ transform: `translateX(-${slideIndex * 100}%)` }}
          >
            {images.map((imgUrl, idx) => (
              <div
                key={idx}
                className="relative shrink-0 w-full h-full cursor-pointer"
                style={{ width: "100%" }}
                onClick={() => openLightbox(idx)}
              >
                {/* Feed: small thumbnail; Lightbox: full size */}
                <img
                  src={feedThumbnail(imgUrl)}
                  alt={`Image ${idx + 1}`}
                  className="h-full w-full object-contain bg-gray-950"
                  loading={idx === 0 ? "eager" : "lazy"}
                />
                {/* Expand icon */}
                <div className="absolute inset-0 flex items-center justify-center opacity-0 hover:opacity-100 transition bg-black/10">
                  <Maximize2 className="h-6 w-6 text-white drop-shadow-lg" />
                </div>
              </div>
            ))}
          </div>

          {/* ── Counter Badge (Instagram-style top-right) ── */}
          <div className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-bold text-white backdrop-blur-sm shadow">
            {slideIndex + 1}
            <span className="opacity-60">/</span>
            {images.length}
          </div>

          {/* ── Prev / Next Arrow Buttons ── */}
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous image"
            className="absolute left-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm transition hover:bg-black/75 active:scale-90 shadow"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={goNext}
            aria-label="Next image"
            className="absolute right-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm transition hover:bg-black/75 active:scale-90 shadow"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          {/* ── Dot Indicators ── */}
          <div className="absolute bottom-2.5 left-0 right-0 flex items-center justify-center gap-1.5">
            {images.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={(e) => goToSlide(idx, e)}
                aria-label={`Go to image ${idx + 1}`}
                className={`rounded-full transition-all duration-200 ${
                  idx === slideIndex
                    ? "h-2 w-5 bg-white shadow"
                    : "h-1.5 w-1.5 bg-white/50 hover:bg-white/80"
                }`}
              />
            ))}
          </div>
        </div>
      )}

      {/* ─── Single Image (Centered with ambient backdrop, full aspect ratio, no cropping) ─── */}
      {hasImages && images.length === 1 && (
        <div
          className="relative flex w-full items-center justify-center overflow-hidden rounded-2xl border border-gray-200/80 bg-gray-100 cursor-pointer group"
          onClick={() => openLightbox(0)}
        >
          {/* Ambient blurred backdrop so tall/portrait images don't leave empty side space */}
          <img
            src={feedThumbnail(images[0])}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover blur-2xl opacity-35 saturate-150"
            loading="lazy"
          />
          <img
            src={feedThumbnail(images[0])}
            alt="Post image"
            className="relative z-10 block h-auto w-auto max-w-full max-h-[min(440px,64dvh)] sm:max-h-[460px] object-contain transition duration-200 group-hover:scale-[1.01]"
            loading="lazy"
          />
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition bg-black/10">
            <Maximize2 className="h-6 w-6 text-white drop-shadow" />
          </div>
        </div>
      )}

      {/* ─── Video Thumbnail (click opens popup) ─── */}
      {hasVideo && (
        <div
          className="relative overflow-hidden rounded-2xl border border-gray-100 bg-black cursor-pointer group"
          onClick={() => setVideoOpen(true)}
        >
          <video
            src={`${video}#t=0.1`}
            muted
            playsInline
            preload="metadata"
            className="pointer-events-none max-h-[480px] w-full object-contain"
          />
          <div className="absolute inset-0 flex items-center justify-center bg-black/20 transition group-hover:bg-black/30">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#6C1C74] text-white shadow-lg transition group-hover:scale-105">
              <Play className="h-6 w-6 fill-white" />
            </span>
          </div>
        </div>
      )}

      {/* ─── Video Lightbox Modal ─── */}
      {videoOpen && hasVideo && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/95 p-4 backdrop-blur-md animate-in fade-in duration-150"
          onClick={() => setVideoOpen(false)}
        >
          {/* Close */}
          <button
            type="button"
            onClick={() => setVideoOpen(false)}
            className="absolute top-4 right-4 z-10 rounded-full bg-white/20 p-2 text-white hover:bg-white/40 transition"
          >
            <X className="h-6 w-6" />
          </button>

          <div
            className="relative max-h-[90vh] max-w-4xl w-full flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <video
              src={video}
              controls
              autoPlay
              playsInline
              className="max-h-[85vh] max-w-full rounded-xl bg-black"
            />
          </div>
        </div>
      )}

      {/* ─── Lightbox Modal (full-size images) ─── */}
      {lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/95 p-4 backdrop-blur-md animate-in fade-in duration-150"
          onClick={() => setLightboxIndex(null)}
        >
          {/* Close */}
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            className="absolute top-4 right-4 z-10 rounded-full bg-white/20 p-2 text-white hover:bg-white/40 transition"
          >
            <X className="h-6 w-6" />
          </button>

          {/* Counter */}
          {images.length > 1 && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">
              {lightboxIndex + 1} / {images.length}
            </div>
          )}

          {/* Full-size image in lightbox */}
          <div
            className="relative max-h-[90vh] max-w-4xl w-full flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={fullSizeUrl(images[lightboxIndex])}
              alt={`Image ${lightboxIndex + 1}`}
              className="max-h-[85vh] max-w-full object-contain rounded-xl"
            />
          </div>

          {/* Lightbox Prev/Next */}
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={lightboxPrev}
                className="absolute left-4 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/40 transition"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={lightboxNext}
                className="absolute right-4 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/40 transition"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          )}

          {/* Lightbox dots */}
          {images.length > 1 && (
            <div className="absolute bottom-6 left-0 right-0 flex justify-center gap-2">
              {images.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxIndex(idx);
                  }}
                  className={`rounded-full transition-all duration-200 ${
                    idx === lightboxIndex
                      ? "h-2 w-6 bg-white"
                      : "h-2 w-2 bg-white/40 hover:bg-white/70"
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
