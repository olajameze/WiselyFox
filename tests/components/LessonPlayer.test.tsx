import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LessonPlayer } from "@/features/learning/ui/LessonPlayer";
import { completeLesson } from "@/features/learning/actions/learning.actions";

vi.mock("@/features/learning/actions/learning.actions", () => ({
  completeLesson: vi.fn(),
}));

describe("LessonPlayer completion errors", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  function renderLessonPlayer() {
    render(
      <LessonPlayer
        subjectSlug="maths"
        lessonSlug="fractions"
        title="Fractions"
        durationMinutes={10}
        steps={[{ title: "Read", content: "Learn about fractions." }]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /tap here once you've read this/i }));
    fireEvent.click(screen.getByRole("button", { name: /finish lesson/i }));
  }

  it("shows a retryable error when lesson completion returns a failure", async () => {
    vi.mocked(completeLesson).mockResolvedValue({
      success: false,
      error: "Could not save your lesson. Please try again.",
    });

    renderLessonPlayer();

    expect(await screen.findByText("Could not save your lesson. Please try again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /finish lesson/i })).toBeEnabled();
  });

  it("shows a retryable error when lesson completion throws", async () => {
    vi.mocked(completeLesson).mockRejectedValue(new Error("network unavailable"));

    renderLessonPlayer();

    expect(
      await screen.findByText(/your lesson progress could not be saved/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /finish lesson/i })).toBeEnabled();
  });
});
