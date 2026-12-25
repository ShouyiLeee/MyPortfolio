import { FiArrowUpRight } from "react-icons/fi";
import ContactForm from "@/components/contact-form";
import FlightCanvas from "@/components/flight-canvas";
import SiteHeader from "@/components/site-header";
import Skills from "@/components/skills";
import { EMAIL, FOCUS, GITHUB, JOURNEY, LINKEDIN, PROJECTS } from "@/lib/content";

export default function Home() {
  return (
    <>
      <a className="skip" href="#about">Skip to content</a>
      <FlightCanvas />
      <SiteHeader />
      <main>
        <section id="home" data-stop className="stop stop-hero">
          <div className="hero">
            <h1><span>DT</span> Le Truong</h1>
            <p className="lede">
              AI engineer in Ho Chi Minh City, building multi-agent systems, LLM products and the backends that keep them running.
            </p>
            <div className="actions">
              <a className="button" href="#chefgpt">See the projects</a>
              <a className="button button-quiet" href={GITHUB} target="_blank" rel="noopener noreferrer">GitHub</a>
            </div>
            <p className="hint">
              <span className="hint-mouse">Drag the planet, click the ship, or press → to fly on</span>
              <span className="hint-touch">Swipe the planet sideways, or tap the ship</span>
            </p>
          </div>
        </section>

        <section id="about" data-stop className="stop">
          <div className="panel">
            <h2 className="rise">Turning ideas into intelligent systems</h2>
            <div className="prose rise">
              <p>
                I&apos;m DT, an IT student at the University of Information Technology, VNU-HCM. I like problems where a language model alone
                isn&apos;t enough: ones that need several agents, good retrieval and a solid backend.
              </p>
              <p>
                I enjoy shipping the whole product, from designing the RAG pipeline to building the Flutter app on top of it. Away from the
                keyboard I&apos;m on a basketball court, where the same things win: teamwork, strategy and execution.
              </p>
            </div>
            <ul className="focus">
              {FOCUS.map((f) => (
                <li key={f.title} className="rise">
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </li>
              ))}
            </ul>
            <ol className="journey rise">
              {JOURNEY.map((j) => (
                <li key={j.year}><strong>{j.year}</strong>{j.text}</li>
              ))}
            </ol>
          </div>
        </section>

        <Skills />

        {PROJECTS.map((p, i) => (
          <section key={p.id} id={p.id} data-stop className="stop stop-project" data-side={i % 2 ? "right" : "left"} style={{ "--accent": p.accent } as React.CSSProperties}>
            <article className="panel">
              <h2 className="rise">{p.title}</h2>
              <p className="subtitle rise">{p.subtitle}<span>{p.status}</span></p>
              <p className="lede rise">{p.description}</p>
              <ul className="highlights rise">
                {p.highlights.map((h) => <li key={h}>{h}</li>)}
              </ul>
              <p className="tags rise">{p.tags.join(", ")}</p>
              <a className="button rise" href={p.github} target="_blank" rel="noopener noreferrer">
                View the source <FiArrowUpRight aria-hidden="true" />
              </a>
            </article>
          </section>
        ))}

        <section id="contact" data-stop className="stop">
          <div className="panel">
            <h2 className="rise">Let&apos;s work together</h2>
            <p className="lede rise">
              I&apos;m open to AI and ML roles, internships and research collaborations.
            </p>
            <ul className="links rise">
              <li><a href={`mailto:${EMAIL}`}>{EMAIL}</a></li>
              <li><a href={GITHUB} target="_blank" rel="noopener noreferrer">github.com/ShouyiLeee</a> 44 public repositories</li>
              <li><a href={LINKEDIN} target="_blank" rel="noopener noreferrer">linkedin.com/in/letrongdaitruong</a></li>
            </ul>
            <ContactForm />
          </div>
          <footer>© {new Date().getFullYear()} Lê Trọng Đại Trường</footer>
        </section>
      </main>
    </>
  );
}
