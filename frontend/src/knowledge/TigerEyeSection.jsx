import React, { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import styles from "./TigerEyeSection.module.css";
import TigerEye108 from "./TigerEye108";
import useBhaktiContent from "./bhaktiContent";

// eslint-disable-next-line react-refresh/only-export-components
export const tigerEyeRoutes = [
  { path: "tiger-eye", element: <TigerEye108 /> },
];

function TigerEyeSection() {
  const navigate = useNavigate();
  const { tigerEye } = useBhaktiContent();
  const tiles = tigerEye.list;
  const [activeSlide, setActiveSlide] = useState(0);
  const trackRef = useRef(null);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return undefined;

    const onScroll = () => {
      const card = el.querySelector(`.${styles.card}`);
      if (!card) return;
      const stylesGap = 16;
      const step = card.offsetWidth + stylesGap;
      if (step <= 0) return;
      const next = Math.round(el.scrollLeft / step);
      setActiveSlide(Math.max(0, Math.min(tiles.length - 1, next)));
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [tiles.length]);

  const goTo = (i) => {
    const el = trackRef.current;
    if (!el) return;
    const card = el.querySelector(`.${styles.card}`);
    if (!card) return;
    el.scrollTo({ left: i * (card.offsetWidth + 16), behavior: "smooth" });
    setActiveSlide(i);
  };

  const step = (dir) => goTo((activeSlide + dir + tiles.length) % tiles.length);

  return (
    <section className={styles.carouselSection}>
      <div className={styles.trackWrapper}>
        <button type="button" className={`${styles.navArrow} ${styles.navPrev}`} onClick={() => step(-1)} aria-label="Previous slide">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <button type="button" className={`${styles.navArrow} ${styles.navNext}`} onClick={() => step(1)} aria-label="Next slide">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
        </button>
        <div className={styles.track} ref={trackRef}>
          {tiles.map((tile) => (
            <div
              key={tile.id}
              className={styles.card}
              style={{ "--card-color": tile.color }}
            >
              <div className={styles.cardLeft} style={{ background: tile.color }}>
                <div className={styles.cardLeftInner}>
                  {tile.eyebrow && (
                    <span className={styles.cardEyebrow}>{tile.eyebrow}</span>
                  )}
                  <h3 className={styles.cardTitle}>{tile.title}</h3>
                  <ul className={styles.cardHighlights}>
                    {tile.highlights.map((h, i) => (
                      <li key={i}>
                        <span className={styles.cardDot} />
                        {h}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className={styles.cardBtn}
                    onClick={() =>
                      navigate("/knowledge/tiger-eye", { state: { tile } })
                    }
                  >
                    {tigerEye.buttonText}
                  </button>
                </div>
              </div>

              <div className={styles.cardRight} style={{ backgroundColor: tile.color }}>
                <img loading="lazy" decoding="async"
                  src={tile.image}
                  alt={tile.title}
                  className={styles.cardImage}
                />
                <div
                  className={styles.cardImageOverlay}
                  style={{
                    background: `linear-gradient(to right, ${tile.color} 0%, ${tile.color}99 18%, transparent 50%)`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.navRow}>
        <div className={styles.dots} role="tablist" aria-label="Tiger Eye slides">
          {tiles.map((tile, i) => (
            <button
              key={tile.id}
              type="button"
              role="tab"
              aria-selected={i === activeSlide}
              className={`${styles.dot} ${i === activeSlide ? styles.dotActive : ""}`}
              onClick={() => goTo(i)}
              aria-label={`Slide ${i + 1}`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

export default TigerEyeSection;
