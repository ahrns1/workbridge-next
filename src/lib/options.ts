// 프로필과 프로젝트에서 같이 쓰는 선택지. 목록을 바꿀 때는 이 파일만 고친다.
// 활동 분야는 예비 제출안(workbridge-app display.ts CATEGORIES)과 같다.
export const CATEGORIES = ["웹 개발", "디자인", "영상", "기타"] as const;

export const BUSINESS_FIELDS = ["IT·플랫폼", "커머스", "교육", "금융", "헬스케어", "미디어·콘텐츠", "제조", "공공", "기타"] as const;

export const SKILL_OPTIONS = [
  "React", "Next.js", "TypeScript", "JavaScript", "Vue.js", "Node.js", "Java", "Spring", "Python", "Django",
  "Kotlin", "Swift", "Flutter", "React Native", "SQL", "AWS", "Figma", "Photoshop", "Illustrator", "Premiere Pro", "After Effects",
] as const;

// 비슷한 이름을 하나로 모은다(RFP 3.1.3 "유사 기술 통합"). 키는 소문자, 공백과 점을 뺀 값이다.
const SKILL_ALIASES: Record<string, string> = {
  react: "React", reactjs: "React", 리액트: "React",
  next: "Next.js", nextjs: "Next.js", 넥스트: "Next.js",
  ts: "TypeScript", typescript: "TypeScript", 타입스크립트: "TypeScript",
  js: "JavaScript", javascript: "JavaScript", 자바스크립트: "JavaScript",
  vue: "Vue.js", vuejs: "Vue.js", node: "Node.js", nodejs: "Node.js",
  java: "Java", 자바: "Java", spring: "Spring", springboot: "Spring", 스프링: "Spring",
  python: "Python", 파이썬: "Python", django: "Django", kotlin: "Kotlin", swift: "Swift", flutter: "Flutter",
  reactnative: "React Native", rn: "React Native", sql: "SQL", mysql: "SQL", postgresql: "SQL", postgres: "SQL",
  aws: "AWS", figma: "Figma", 피그마: "Figma", photoshop: "Photoshop", 포토샵: "Photoshop",
  illustrator: "Illustrator", 일러스트레이터: "Illustrator", premiere: "Premiere Pro", premierepro: "Premiere Pro",
  프리미어: "Premiere Pro", aftereffects: "After Effects", 애프터이펙트: "After Effects",
};

export function normalizeSkill(raw: string): string | null {
  const trimmed = raw.trim().slice(0, 30);
  if (!trimmed) return null;
  const key = trimmed.toLowerCase().replace(/[\s.]/g, "");
  return SKILL_ALIASES[key] ?? trimmed;
}

export function normalizeSkills(values: string[]): string[] {
  const out: string[] = [];
  for (const v of values) {
    const s = normalizeSkill(v);
    if (s && !out.includes(s)) out.push(s);
  }
  return out.slice(0, 20);
}
