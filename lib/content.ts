export const EMAIL = "22521576@gm.uit.edu.vn";
export const GITHUB = "https://github.com/ShouyiLeee";
export const LINKEDIN = "https://linkedin.com/in/letrongdaitruong";

/** One entry per stop on the flight, in page order. Ids match lib/scene/flight.ts. */
export const STOPS = [
  { id: "home", label: "Start" },
  { id: "about", label: "About" },
  { id: "skills", label: "Skills" },
  { id: "chefgpt", label: "ChefGPT" },
  { id: "vdt", label: "Patient Flow" },
  { id: "mom", label: "MoM Note Agent" },
  { id: "skin", label: "Skin Lesion Classifier" },
  { id: "contact", label: "Contact" },
] as const;

export const NAV = [
  { label: "About", href: "#about" },
  { label: "Skills", href: "#skills" },
  { label: "Projects", href: "#chefgpt" },
  { label: "Contact", href: "#contact" },
];

export interface Project {
  id: string;
  title: string;
  subtitle: string;
  status: string;
  description: string;
  highlights: string[];
  tags: string[];
  github: string;
  accent: string;
}

export const PROJECTS: Project[] = [
  {
    id: "chefgpt",
    title: "ChefGPT",
    subtitle: "AI cooking and nutrition assistant",
    status: "MVP",
    description:
      "A full-stack mobile app that turns whatever is in the fridge into recipes, plans the week's meals and tracks nutrition. Powered by Gemini 2.5 Flash.",
    highlights: [
      "Recipe suggestions from fridge photos",
      "Ingredient recognition with Gemini Vision",
      "Weekly meal plans built around nutrition goals",
      "Community recipe search backed by RAG",
    ],
    tags: ["Flutter", "FastAPI", "Gemini API", "RAG", "PostgreSQL", "Python", "Riverpod"],
    github: `${GITHUB}/ChefGPT-MobileCookingAndNutritionAssistant`,
    accent: "#4fd6b4",
  },
  {
    id: "vdt",
    title: "Patient Flow",
    subtitle: "Multi-agent healthcare system, VDT 2025",
    status: "Competition entry",
    description:
      "Submitted to Vietnam Developer Technologies 2025. A LangGraph multi-agent system that routes emergency patients through triage, dispatch and hospital matching.",
    highlights: [
      "Medical triage from text and images",
      "Hospital matching by location",
      "Ambulance dispatch prioritisation",
      "Built around the Vietnamese healthcare system",
    ],
    tags: ["LangGraph", "Gemini 2.0", "Python", "Multi-agent", "FastAPI"],
    github: `${GITHUB}/VDT2025_MultiAgentSystemForPatientFlowScheduling`,
    accent: "#8fd3f5",
  },
  {
    id: "mom",
    title: "MoM Note Agent",
    subtitle: "Interview note assistant",
    status: "MVP",
    description:
      "Four cooperating agents turn raw interview notes into structured insight, spot performance patterns over time and write mock interview questions.",
    highlights: [
      "Note, Analysis, Simulation and Memory agents",
      "Semantic search on a Qdrant vector database",
      "Performance pattern detection with RAG",
      "Mock interview question generation",
    ],
    tags: ["LangGraph", "LangChain", "FastAPI", "Qdrant", "PostgreSQL", "Gemini"],
    github: `${GITHUB}/MoM_NoteAssistantAgent`,
    accent: "#f0b6b0",
  },
  {
    id: "skin",
    title: "Skin Lesion Classifier",
    subtitle: "Medical computer vision, CS231",
    status: "Research",
    description:
      "A deep learning study on the HAM10000 dataset, comparing an SVM on VGG16 features with a VGG16 fine-tuned end to end.",
    highlights: [
      "Seven classes of skin lesion",
      "Classical ML against transfer learning",
      "Comparative performance analysis",
      "Image preprocessing and augmentation",
    ],
    tags: ["TensorFlow", "VGG16", "OpenCV", "scikit-learn", "Python"],
    github: `${GITHUB}/CS231-Skin-Lesion-Classification`,
    accent: "#ffb35c",
  },
];

export const FOCUS = [
  { title: "AI and machine learning", text: "LLM-powered applications, multi-agent systems and computer vision models." },
  { title: "Backend for AI", text: "FastAPI services, RAG pipelines, vector databases and real-time AI features." },
  { title: "Research", text: "From skin lesion classification with VGG16 to patient flow optimisation with LangGraph." },
];

export const JOURNEY = [
  { year: "2022", text: "Started B.Sc. at UIT" },
  { year: "2023", text: "Computer vision and deep learning" },
  { year: "2024", text: "LLM and RAG pipeline engineering" },
  { year: "2025", text: "Multi-agent AI systems" },
];
