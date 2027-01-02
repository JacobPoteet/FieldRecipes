import { useId, useState, type KeyboardEvent } from "react";
import { nameOfTag, sourceOf, tagFrom } from "../shared/tags.ts";
import { Icon } from "./icons.tsx";

type Props = { tags: string[]; known: string[]; sources: string[]; onTags: (tags: string[], label: string) => void };

// A recipe's tags. The ones that say where it is from are there to press until
// it has one.
export function Tags({ tags, known, sources, onTags }: Props) {
  const [typed, setTyped] = useState("");
  // The one he put on last, which lands like a stamp.
  const [stamped, setStamped] = useState<string | null>(null);
  const source = sourceOf(tags, sources);
  const list = useId();
  const put = (tag: string) => {
    setStamped(tag);
    onTags([...tags, tag], `tag ${nameOfTag(tag)}`);
  };
  const add = (text: string) => {
    const tag = tagFrom(text, [...tags, ...sources, ...known]);
    setTyped("");
    if (tag && !tags.includes(tag)) put(tag);
  };
  const remove = (tag: string) => onTags(tags.filter((each) => each !== tag), `untag ${nameOfTag(tag)}`);
  const press = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      add(typed);
    } else if (event.key === "Backspace" && !typed && tags.length > 0) remove(tags.at(-1)!);
  };
  return (
    <div className="tags">
      {tags.filter((tag) => !sources.includes(tag)).map((tag) => (
        <button key={tag} type="button" className={tag === stamped ? "tag on stamped" : "tag on"} aria-label={`Remove the tag ${nameOfTag(tag)}`} title="Remove" onClick={() => remove(tag)}>
          {nameOfTag(tag)}
          <Icon name="cross" />
        </button>
      ))}
      {sources.filter((tag) => source === null || tags.includes(tag)).map((tag) => (
        <button key={tag} type="button" className={!tags.includes(tag) ? "tag" : tag === stamped ? "tag on stamped" : "tag on"} aria-pressed={tags.includes(tag)} onClick={() => (tags.includes(tag) ? remove(tag) : put(tag))}>
          {nameOfTag(tag)}
        </button>
      ))}
      <input type="text" aria-label="Add a tag" placeholder="Add a tag" list={list} value={typed} autoComplete="off" onChange={(event) => setTyped(event.target.value)} onKeyDown={press} onBlur={() => typed.trim() && add(typed)} />
      <datalist id={list}>
        {known.filter((tag) => !tags.includes(tag)).map((tag) => (
          <option key={tag} value={nameOfTag(tag)} />
        ))}
      </datalist>
    </div>
  );
}
