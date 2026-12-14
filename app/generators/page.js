import SubscriptionOptions from '../components/SubscriptionOptions';
import PageFrame from "../components/PageFrame";
import styles from "../components/page-frame.module.css";

export const metadata={title:"Generators | TEACH",description:"Activity planning and thoughtful tools for your family's learning."};

export default function Page(){
 return <PageFrame eyebrow="TOOLS FOR YOUR FAMILY" title="Generators" image="/Icons/generators.png" introduction="Thoughtful tools for the ideas, learning, and experience your family is building.">
  <section className={styles.sectionNarrow} aria-labelledby="activity-generator">
   <h2 id="activity-generator">Activity &amp; Enrichment Generator</h2>
   <p>Explore a topic together with activities shaped around your children, available time, budget, and supplies. Choose from three ideas, develop a full plan, or look for related field trip opportunities.</p>
   <div className={styles.actions}><a className={styles.primary} href="/generators/activity">Open Activity Generator →</a></div>
   <p className={styles.muted}>Sign in with the TEACH account that has generator access.</p>
   <p>Both subscriptions include 120 credits each calendar month. The allowance resets on the first of the month at midnight UTC. Unused monthly credits expire. Purchased credits carry forward and require an active subscription.</p>
   <p>One credit covers a supply list, three ideas or a substitution. A full plan uses 3 credits, a revision uses 2 and a field trip search uses 5.</p>
   <SubscriptionOptions product="activity-generator"/>
  </section>
  <section className={`${styles.section} ${styles.soft}`} aria-labelledby="more-generators">
   <h2 id="more-generators">High school records and more</h2>
   <div className={styles.gridTwo}>
    <article className={styles.card}><h3>Transcript Architect</h3><p>Turn completed coursework and substantial learning experiences into a polished, accurate transcript. $79 per student, three years of updates, and checks for 12 unique colleges.</p><a className={styles.primary} href="/generators/transcript">Open Transcript Architect →</a></article>
    <article className={styles.card}><span className={`${styles.badge} ${styles.pending}`}>Coming soon</span><h3>Legacy Generator</h3><p>Preserve meaningful experience and the stories that matter.</p></article>
   </div>
  </section>
 </PageFrame>;
}
