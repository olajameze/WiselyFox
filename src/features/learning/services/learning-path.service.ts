import { ageBandProximity } from "@/data/age-bands";
import { prisma } from "@/shared/lib/prisma";
import { adjustDifficulty } from "@/features/learning/services/learning-engine.service";

export type LessonRecommendation = {
  subjectSlug: string;
  subjectTitle: string;
  lessonSlug: string;
  lessonTitle: string;
  reason: string;
  href: string;
};

const LEVEL_TO_DIFFICULTY: Record<string, number> = {
  Foundation: 1,
  Emerging: 1,
  Developing: 2,
  Advanced: 3,
};

export async function getAdaptiveRecommendations(
  childId: string,
  limit = 3,
): Promise<LessonRecommendation[]> {
  const child = await prisma.childProfile.findUnique({
    where: { id: childId },
    include: {
      learningProfile: true,
      masteryRecords: true,
      assessments: { orderBy: { completedAt: "desc" }, take: 1 },
      lessonCompletions: {
        select: { subjectSlug: true, lessonSlug: true },
      },
    },
  });
  if (!child?.learningProfile) return [];

  const latestAssessment = child.assessments[0];
  const levelLabel = latestAssessment?.levelResult ?? "Developing";
  const assessmentDifficulty = LEVEL_TO_DIFFICULTY[levelLabel] ?? 2;
  const masteryBySkill = new Map(
    child.masteryRecords.map((record) => [record.skillSlug, record.masteryScore]),
  );
  const completedLessons = new Set(
    child.lessonCompletions.map(
      (completion) => `${completion.subjectSlug}:${completion.lessonSlug}`,
    ),
  );

  const subjects = await prisma.subject.findMany({
    where: { published: true },
    include: {
      lessons: {
        where: { published: true },
        orderBy: { difficulty: "asc" },
      },
    },
  });

  const recommendations: LessonRecommendation[] = [];

  for (const subject of subjects) {
    const sortedLessons = [...subject.lessons].sort(
      (a, b) => ageBandProximity(child.ageBand, a.ageBand) - ageBandProximity(child.ageBand, b.ageBand),
    );
    const ageLessons = sortedLessons.filter(
      (l) => ageBandProximity(child.ageBand, l.ageBand) <= 1,
    );
    const pool = ageLessons.length > 0 ? ageLessons : sortedLessons;
    if (pool.length === 0) continue;

    const remainingLessons = pool.filter(
      (lesson) => !completedLessons.has(`${subject.slug}:${lesson.slug}`),
    );
    if (remainingLessons.length === 0) continue;

    const skillSlug = `${subject.slug}:foundation`;
    const mastery = masteryBySkill.get(skillSlug) ?? 0;
    const targetDifficulty = adjustDifficulty(mastery / 100, assessmentDifficulty);

    const candidates = remainingLessons.filter(
      (lesson) => Math.abs(lesson.difficulty - targetDifficulty) <= 1,
    );
    const lesson =
      candidates.find((candidate) => mastery < 80 || candidate.difficulty >= targetDifficulty) ??
      remainingLessons[0];

    let reason = `Matched to your ${levelLabel.toLowerCase()} level`;
    if (mastery < 50) reason = `Build ${subject.title.toLowerCase()} foundations`;
    else if (mastery >= 80) reason = `Stretch challenge in ${subject.title.toLowerCase()}`;
    else if (mastery >= 50) reason = `Keep growing in ${subject.title.toLowerCase()}`;

    recommendations.push({
      subjectSlug: subject.slug,
      subjectTitle: subject.title,
      lessonSlug: lesson.slug,
      lessonTitle: lesson.title,
      reason,
      href: `/learn/lesson/${subject.slug}/${lesson.slug}`,
    });
  }

  return recommendations
    .sort(
      (a, b) =>
        (masteryBySkill.get(`${a.subjectSlug}:foundation`) ?? 0) -
        (masteryBySkill.get(`${b.subjectSlug}:foundation`) ?? 0),
    )
    .slice(0, limit);
}
