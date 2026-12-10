import React from "react";
import { useNavigate } from "react-router-dom";
import styles from "./KnowledgeHero.module.css";
import useBhaktiContent from "./bhaktiContent";

function KnowledgeHero() {
  const navigate = useNavigate();
  const { hero } = useBhaktiContent();

  return (
    <div className={styles.knowledgeHeroesSection}>
      <div className={styles.heroesLeft}>
        <h1 className={styles.knowledgeMainTitles}>
          <span style={{ color: '#4A0B1D' }}>{hero.line1}</span>
          <br />
          <span style={{ color: "#E07B39" }}>{hero.line2}</span>
        </h1>
        <div className={styles.heroBtns}>
          <button
            className={styles.btnPrimary}
            onClick={hero.buttonLink ? () => navigate(hero.buttonLink) : undefined}
          >
            {hero.buttonText}
          </button>
        </div>
      </div>
      <div className={styles.heroesRight}>
        <img src={hero.image} alt="Bhakti" className={styles.heroesBhaktiImg} />
      </div>
    </div>
  );
}

export default KnowledgeHero;
