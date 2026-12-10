import { useNavigate } from "react-router-dom";
import styles from "./StructuredPractices.module.css";
import useBhaktiContent from "../knowledge/bhaktiContent";

function StructuredPractices() {
  const navigate = useNavigate();
  const { structuredPractices } = useBhaktiContent();
  const { title, tagline, buttonText, list: practices } = structuredPractices;

  return (
    <section className={styles.section} aria-labelledby="structured-practices-title">
      <div className={styles.inner}>
        <h2 id="structured-practices-title" className={styles.title}>
          {title}
          {tagline ? (
            <>
              {" - "}
              <span className={styles.titleTagline}>{tagline}</span>
            </>
          ) : null}
        </h2>

        <div className={styles.grid}>
          {practices.map((practice, i) => {
            const isLast = i === practices.length - 1;
            return (
              <div
                key={practice.id}
                className={`${styles.card} ${isLast ? styles.cardAccent : ""}`}
                onClick={() => practice.route && navigate(practice.route)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter" && practice.route) navigate(practice.route); }}
              >
                <span className={styles.number}>{String(i + 1).padStart(2, "0")}</span>
                <h3 className={styles.cardTitle}>{practice.title}</h3>
                <p className={styles.hook}>{practice.hook}</p>
                <p className={styles.description}>{practice.description}</p>
                <button
                  className={styles.exploreBtn}
                  onClick={(e) => { e.stopPropagation(); if (practice.route) navigate(practice.route); }}
                >
                  {buttonText}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default StructuredPractices;
