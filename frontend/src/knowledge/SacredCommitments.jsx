import React, { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import styles from "./SacredCommitments.module.css";
import MantraSadhana108 from "./MantraSadhana108";
import GitaWisdomPath40Day from "./GitaWisdomPath40Day";
import DhyanChallenge21 from "./DhyanChallenge21";
import useBhaktiContent from "./bhaktiContent";

// eslint-disable-next-line react-refresh/only-export-components
export const commitmentRoutes = [
  { path: "108-day-sadhana",     element: <MantraSadhana108 /> },
  { path: "40-day-gita-wisdom",  element: <GitaWisdomPath40Day /> },
  { path: "21-day-dhyan",        element: <DhyanChallenge21 /> },
];

function SacredCommitments() {
  const navigate = useNavigate();
  const { commitments: commitContent } = useBhaktiContent();
  const commitments = commitContent.list;
  const [activeSlide, setActiveSlide] = useState(0);
  const [commitHovered, setCommitHovered] = useState(false);
  const trackOuterRef = useRef(null);
  const [outerWidth, setOuterWidth] = useState(0);

  useEffect(() => {
    const el = trackOuterRef.current;
    if (!el) return;
    setOuterWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setOuterWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const PEEK = 88;
  const GAP = 16;
  const cardWidth = outerWidth ? outerWidth - PEEK - GAP : 0;
  const step = cardWidth + GAP;

  const lastSlide = Math.max(0, commitments.length - 1);
  const slide = Math.min(activeSlide, lastSlide);
  const prevSlide = () => setActiveSlide((p) => Math.max(0, Math.min(p, lastSlide) - 1));
  const nextSlide = () => setActiveSlide((p) => Math.min(lastSlide, p + 1));

  return (
    <section className={styles.commitmentsSection}>
      <div className={styles.commitmentsHeader}>
        <h2 className={styles.commitmentsHeading}>
          <span className={styles.commitmentsHeadingAccent}>{commitContent.headingAccent}</span>{" "}
          <span className={styles.commitmentsHeadingPrimary}>{commitContent.headingPrimary}</span>
        </h2>
      </div>

      <div
        className={styles.commitTrackWrapper}
        onMouseEnter={() => setCommitHovered(true)}
        onMouseLeave={() => setCommitHovered(false)}
      >
        <div className={styles.commitTrackOuter} ref={trackOuterRef}>
          <div
            className={styles.commitTrack}
            style={{ transform: `translateX(${-slide * step}px)` }}
          >
            {commitments.map((item, idx) => (
              <div
                key={item.id ?? idx}
                className={styles.commitmentCard}
                data-scroll-id={`commit-${idx}`}
                style={{ "--card-color": item.color, width: cardWidth || undefined }}
              >
                <div className={styles.commitCardLeft} style={{ background: item.color }}>
                  <div className={styles.commitCardLeftInner}>
                    <span className={styles.commitSubtitle}>{item.subtitle}</span>
                    <span className={styles.commitDevotees}>{item.devotees}</span>
                    <h3 className={styles.commitTitle}>{item.title}</h3>
                    <p className={styles.commitDescription}>{item.description}</p>
                    <ul className={styles.commitHighlights}>
                      {item.highlights.map((h, i) => (
                        <li key={i}>
                          <span className={styles.commitDot} />
                          {h}
                        </li>
                      ))}
                    </ul>
                    <button
                      className={styles.btnJoinChallenge}
                      onClick={() => { if (item.route) { navigate(item.route); } }}
                    >
                      {item.buttonText || "Join Challenge"}
                    </button>
                  </div>
                </div>

                <div className={styles.commitCardRight} style={{ backgroundColor: item.color }}>
                  <img loading="lazy" decoding="async" src={item.image} alt={item.title} className={styles.commitCardImage} />
                  <div
                    className={styles.commitCardImageOverlay}
                    style={{
                      background: `linear-gradient(to right, ${item.color} 0%, ${item.color}99 18%, transparent 50%)`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <button
          className={`${styles.commitEdgeArrow} ${styles.commitEdgeArrowLeft} ${
            commitHovered && slide > 0
              ? styles.commitEdgeArrowVisible
              : styles.commitEdgeArrowHidden
          }`}
          onClick={prevSlide}
          aria-label="Previous"
        >
          ‹
        </button>

        <button
          className={`${styles.commitEdgeArrow} ${
            commitHovered && slide < lastSlide
              ? styles.commitEdgeArrowVisible
              : styles.commitEdgeArrowHidden
          }`}
          onClick={nextSlide}
          aria-label="Next"
        >
          ›
        </button>
      </div>

      <div className={styles.commitNavRow}>
        <div className={styles.commitDots}>
          {commitments.map((_, i) => (
            <button
              key={i}
              className={`${styles.commitDot2} ${i === slide ? styles.commitDotActive : ""}`}
              onClick={() => setActiveSlide(i)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

export default SacredCommitments;
