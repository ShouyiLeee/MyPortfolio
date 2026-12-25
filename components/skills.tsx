import type { IconType } from "react-icons";
import { FaJava } from "react-icons/fa";
import {
  SiCplusplus, SiDart, SiDjango, SiDocker, SiFastapi, SiFlutter, SiGit, SiGithub, SiGooglegemini, SiJavascript, SiLangchain,
  SiMongodb, SiMysql, SiNextdotjs, SiOpencv, SiPostgresql, SiPython, SiPytorch, SiReact, SiRedis, SiScikitlearn, SiSpringboot,
  SiSqlite, SiTensorflow, SiTypescript,
} from "react-icons/si";

const GROUPS: { label: string; skills: [string, IconType][] }[] = [
  { label: "AI and ML", skills: [["PyTorch", SiPytorch], ["TensorFlow", SiTensorflow], ["scikit-learn", SiScikitlearn], ["OpenCV", SiOpencv], ["LangChain", SiLangchain], ["Gemini API", SiGooglegemini]] },
  { label: "Backend", skills: [["FastAPI", SiFastapi], ["Django", SiDjango], ["Spring Boot", SiSpringboot]] },
  { label: "Languages", skills: [["Python", SiPython], ["TypeScript", SiTypescript], ["JavaScript", SiJavascript], ["Dart", SiDart], ["Java", FaJava], ["C++", SiCplusplus]] },
  { label: "Web and mobile", skills: [["Flutter", SiFlutter], ["Next.js", SiNextdotjs], ["React", SiReact]] },
  { label: "Data", skills: [["PostgreSQL", SiPostgresql], ["MongoDB", SiMongodb], ["MySQL", SiMysql], ["SQLite", SiSqlite], ["Redis", SiRedis]] },
  { label: "Tooling", skills: [["Docker", SiDocker], ["Git", SiGit], ["GitHub", SiGithub]] },
];

export default function Skills() {
  return (
    <section id="skills" data-stop className="stop">
      <div className="panel panel-wide">
        <h2 className="rise">The tools I build with</h2>
        <p className="lede rise">
          I work mostly on RAG pipelines, multi-agent systems, LLM integration and computer vision, with LangGraph and Qdrant close at hand.
        </p>
        <dl className="loadout">
          {GROUPS.map((group, i) => (
            <div key={group.label} className="rise" data-band={i}>
              <dt>{group.label}</dt>
              <dd>
                <ul>
                  {group.skills.map(([name, Icon]) => (
                    <li key={name}><Icon aria-hidden="true" />{name}</li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
