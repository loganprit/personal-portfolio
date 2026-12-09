import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { ArrowRight, FileText, Github } from "lucide-react";
import { captureEvent } from "@/lib/analytics";
import { ExperienceTabsFromSearch } from "@/components/shared/ExperienceTabsFromSearch";
import { SiteFooter } from "@/components/shared/SiteFooter";
import { currentRole } from "@/data/current-role";
import { education } from "@/data/education";
import { personal } from "@/data/personal";
import { experiences, selectedFloqastOutcomes } from "@/data/work-history";
import {
  PageStagger,
  ExperienceStagger,
} from "@/components/shared/PageStagger";
import {
  parseExperienceSearch,
  type ExperienceTimeline,
  type ExperienceView,
} from "@/lib/experience";

const experienceTimelines = {
  work: { experience: "work", currentRole, entries: experiences },
  education: { experience: "education", entries: education },
} satisfies Record<ExperienceView, ExperienceTimeline>;

const siteUrl = "https://loganpritchett.me/";
const pageTitle = `${personal.name} - ${personal.title}`;
const shareImage = `${siteUrl}og-image.png`;
const shareImageAlt = "Logan Pritchett, Software Engineer. loganpritchett.me";

export const Route = createFileRoute("/")({
  validateSearch: parseExperienceSearch,
  search: {
    middlewares: [stripSearchParams({ experience: "work" })],
  },
  ssr: true,
  staleTime: Infinity,
  head: () => ({
    meta: [
      { title: pageTitle },
      { name: "description", content: personal.shortBio },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: personal.name },
      { property: "og:title", content: pageTitle },
      { property: "og:description", content: personal.shortBio },
      { property: "og:url", content: siteUrl },
      { property: "og:image", content: shareImage },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: shareImageAlt },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: pageTitle },
      { name: "twitter:description", content: personal.shortBio },
      { name: "twitter:image", content: shareImage },
      { name: "twitter:image:alt", content: shareImageAlt },
    ],
    links: [{ rel: "canonical", href: siteUrl }],
  }),
  headers: () => ({
    "Cache-Control":
      "public, max-age=0, s-maxage=31536000, stale-while-revalidate=86400",
  }),
  component: Home,
});

function Home() {
  return (
    <div className="field-manual min-h-screen">
      <main id="main-content" tabIndex={-1}>
        <section id="hero" tabIndex={-1} className="manual-hero">
          <div className="manual-sheet">
            <div className="manual-paper" aria-hidden="true" />
            <div className="manual-copy">
              <h1 id="name" className="manual-name">
                <span>Logan</span>
                <span>Pritchett</span>
              </h1>
              <p className="manual-role">
                {currentRole.title} · {currentRole.company} · Orange, Texas
              </p>
              <p className="manual-thesis">{personal.shortBio}</p>
              <nav
                className="manual-routes"
                aria-label="Get in touch and view work"
              >
                <a
                  className="manual-route-primary"
                  href={personal.resumeUrl}
                  onClick={() =>
                    captureEvent("resume_requested", { placement: "hero" })
                  }
                >
                  <FileText aria-hidden="true" />
                  View resume
                </a>
                <a
                  href={`mailto:${personal.email}`}
                  onClick={() =>
                    captureEvent("email_contact_requested", {
                      placement: "hero",
                    })
                  }
                >
                  Email Logan
                  <ArrowRight aria-hidden="true" />
                </a>
                <a
                  href={
                    personal.socials.find(({ name }) => name === "GitHub")?.url
                  }
                  onClick={() =>
                    captureEvent("social_link_opened", {
                      destination: "github",
                      placement: "hero",
                    })
                  }
                >
                  <Github aria-hidden="true" />
                  GitHub
                </a>
              </nav>
              <p className="manual-evidence-label">At FloQast</p>
              <ul
                className="manual-evidence"
                aria-label="Selected FloQast results"
              >
                {selectedFloqastOutcomes.map((achievement) => (
                  <li key={achievement}>
                    <span>
                      {achievement
                        .split(/(40×|91%)/)
                        .map((part) =>
                          part === "40×" || part === "91%" ? (
                            <strong key={part}>{part}</strong>
                          ) : (
                            part
                          ),
                        )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <figure className="manual-portrait">
              <img
                src={personal.avatar}
                srcSet="/images/profile-280.webp 280w, /images/profile-560.webp 560w"
                sizes="(max-width: 700px) 110px, 280px"
                alt="Logan Pritchett smiling in a blue-lit room"
                width={560}
                height={560}
                fetchPriority="high"
                decoding="async"
              />
            </figure>
          </div>
        </section>

        <div className="manual-sections">
          <ExperienceTabsFromSearch
            timelines={experienceTimelines}
            className="manual-timeline"
          />
          <ExperienceStagger />

          <section
            id="story"
            tabIndex={-1}
            className="manual-section story-sheet"
          >
            <header className="manual-section-heading">
              <h2>The route here wasn’t linear.</h2>
            </header>
            <div className="story-ledger">
              {personal.bio.map((item) => (
                <article key={item.label}>
                  <h3>{item.label}</h3>
                  <p>{item.description}</p>
                </article>
              ))}
            </div>
          </section>

          <section
            id="skills"
            tabIndex={-1}
            className="manual-section skills-sheet"
          >
            <header className="manual-section-heading">
              <h2>Tools I reach for.</h2>
            </header>
            <ul className="manual-skills">
              {personal.skills.map((skill) => (
                <li key={skill}>{skill}</li>
              ))}
            </ul>
          </section>

          <section
            id="contact"
            tabIndex={-1}
            className="manual-section contact-sheet"
          >
            <div>
              <h2>Have a hard problem worth solving?</h2>
              <p>
                I’m always interested in thoughtful engineering work, useful
                tools, and the people building them.
              </p>
            </div>
            <div className="manual-contact-actions">
              <a
                href={`mailto:${personal.email}`}
                onClick={() =>
                  captureEvent("email_contact_requested", {
                    placement: "contact_section",
                  })
                }
              >
                Email Logan
                <ArrowRight aria-hidden="true" />
              </a>
            </div>
          </section>

          <SiteFooter className="manual-footer" />
        </div>
      </main>
      <PageStagger />
    </div>
  );
}
