import { useEffect, useRef, useState } from "react";
import type { Answered } from "../shared/draft.ts";

type Props = { questions: string[]; busy: boolean; onAnswer: (answers: Answered[]) => void; onStop: () => void };

// A few questions at a time. An empty answer passes one over for good.
export function Interview({ questions, busy, onAnswer, onStop }: Props) {
  const [answers, setAnswers] = useState<string[]>(() => questions.map(() => ""));
  const first = useRef<HTMLTextAreaElement>(null);
  useEffect(() => first.current?.focus(), []);
  const done = () => onAnswer(questions.map((question, i) => ({ question, answer: answers[i]!.trim() })));
  return (
    <section className="interview" aria-label="Questions">
      {questions.map((question, i) => (
        <label key={question}>
          <span>{question}</span>
          <textarea
            ref={i === 0 ? first : undefined}
            rows={1}
            value={answers[i]}
            disabled={busy}
            onChange={(event) => setAnswers(answers.map((each, j) => (j === i ? event.target.value : each)))}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || busy) return;
              event.preventDefault();
              done();
            }}
          />
        </label>
      ))}
      <div>
        <button type="button" className="press" disabled={busy} title="Ctrl+Enter" onClick={done}>
          {busy ? "Claude is writing it in" : answers.some((answer) => answer.trim()) ? "Write it in" : "Pass on these"}
        </button>
        {!busy && (
          <button type="button" className="fine" onClick={onStop}>
            enough questions
          </button>
        )}
      </div>
    </section>
  );
}
