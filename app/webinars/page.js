import {publicPlayer} from '../lib/public-player.mjs';
import SiteFooter from "../components/SiteFooter";
import Header from "../components/Header";
import GuestWebinars from "./GuestWebinars";
import styles from "./page.module.css";

export const metadata = {
  alternates: { canonical: "/webinars" },
  openGraph: { url: "/webinars", images: ["/webinars/common-questions-directory.jpg"] },
  title: "Webinars & Videos | TEACH",
  description: "Free homeschool webinars with Jana Sheridan. Explore 5 Shifts to Stress-Free Homeschooling and answers to common homeschooling questions.",
};

export default async function Webinars({ searchParams }) {
  const { webinar } = await searchParams;
  return <>
    <div className="atmosphere-band" aria-hidden="true" />
    <Header />
    <main className={styles.page}>
      <section className={styles.heading}>
        <h1>Webinars &amp; Videos</h1>
        <p>Free homeschooling webinars with Jana Sheridan.</p>
      </section>
      <GuestWebinars shiftsOpen={!!(await publicPlayer('5-shifts'))} initialSelection={webinar} />

      <section className={styles.about}>
        <div className={styles.aboutInner}><p className={styles.eyebrow}>YOUR PRESENTER</p><h2>Meet Jana Sheridan</h2><p>A veteran homeschool mom and former private Christian school principal, Jana brings more than 25 years of teaching experience across every grade level. She has led a homeschool support group of more than 100 families and written a newspaper column on parenting and children’s health.</p></div>
      </section>
      <section className={styles.next} id="next-step"><p className={styles.eyebrow}>WHEN YOU’RE READY FOR YOUR NEXT STEP</p><h2>Put what you learn into practice.</h2><div className={styles.nextLinks}>
        <a href="/blueprint"><img className={styles.productThumbnail} src="/products/homeschool-success-blueprint-approved.jpg" width="1200" height="800" alt="Homeschool Success Blueprint product cover" /><div><span>GUIDANCE FOR PARENTS</span><h3>Homeschool Success Blueprint</h3><p>A six-module course to help you build your homeschool with confidence.</p><strong>Explore Blueprint →</strong></div></a>
        <a href="/curriculum/gap"><img className={styles.productThumbnail} src="/products/gap-curriculum-thumbnail.jpg" width="800" height="450" alt="GAP Get Away Plan curriculum product artwork for all four grade bands" /><div><span>CURRICULUM FOR CHILDREN</span><h3>GAP Curriculum</h3><p>Start homeschooling in 20 minutes, with 4–6 weeks of complete curriculum. Zero worksheets. No additional purchases.</p><strong>Explore GAP →</strong></div></a>
      </div></section>
    </main>
    <SiteFooter />
  </>;
}
