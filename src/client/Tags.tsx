import { useId, useState, type KeyboardEvent } from "react";
import { nameOfTag, tagFrom } from "../shared/tags.ts";
import { Icon } from "./icons.tsx";

type Props = { tags: string[]; known: string[]; sources: string[]; onTags: (tags: string[], label: string) => void };

// A recipe's tags. The ones that say where a recipe is from are always there
// to press, since each recipe has one.
export function Tags({ tags, known, sources, onTags }: Props) {
  const [typed, setTyped] = useState("");
  const list = useId();
  const add = (text: string) => {
    const tag = tagFrom(text, [...tags, ...sources, ...known]);
    setTyped("");
    if (tag && !tags.includes(tag)) onTags([...tags, tag], `tag ${nameOfTag(tag)}`);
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
        <button key={tag} type="button" className="tag on" aria-label={`Remove the tag ${nameOfTag(tag)}`} title="Remove" onClick={() => remove(tag)}>
          {nameOfTag(tag)}
          <Icon name="cross" />
        </button>
      ))}
      {sources.map((tag) => (
        <button key={tag} type="button" className={tags.includes(tag) ? "tag on" : "tag"} aria-pressed={tags.includes(tag)} onClick={() => (tags.includes(tag) ? remove(tag) : onTags([...tags.filter((each) => !sources.includes(each)), tag], `tag ${nameOfTag(tag)}`))}>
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
