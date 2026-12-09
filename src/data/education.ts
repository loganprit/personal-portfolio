import type { Education } from "./types";

export const education: Education[] = [
  {
    institution: "Chegg Skills (Thinkful)",
    degree: "Software Engineering Certificate",
    field: "Full-Stack JavaScript Development",
    location: "Remote",
    period: "OCTOBER 2023 — OCTOBER 2024",
    description:
      "Intensive full-stack JavaScript program covering modern web development, RESTful API design, algorithms, and data structures.",
    achievements: [
      "Built full-stack applications with React and Node.js",
      "Designed and implemented RESTful APIs with Express and PostgreSQL",
      "Studied algorithms and data structures for technical problem-solving",
    ],
    technologies: [
      "JavaScript",
      "React",
      "Node.js",
      "Express",
      "PostgreSQL",
      "HTML",
      "CSS",
    ],
    logo: "/logos/chegg.webp",
  },
  {
    institution: "University of Louisiana at Lafayette",
    degree: "Chemical Engineering",
    location: "Lafayette, LA",
    period: "AUGUST 2018 — DECEMBER 2022",
    description:
      "Studied chemical engineering and conducted hands-on Energy Institute research through December 2022 before transitioning to software engineering.",
    achievements: [
      "Research apprentice studying bio-oil catalytic conversion using proprietary GC/MS reactor integration",
      "Operated and maintained GC/MS and Shimadzu TOC analytical instruments",
    ],
    technologies: ["MATLAB", "GC/MS", "Process Simulation"],
    logo: "/logos/ull.webp",
  },
];
