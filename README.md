<div align="center">

# Field Recipes

**Finds the half-written recipes in your Day One journal, and the ingredients you forgot to use.**

<img alt="An open field notebook in front of dark pines, with a fox on its top edge. The kraft cover lists recipes, with a mark for what each still needs, and shows that this PC and Day One match. The page shows a tomato soup recipe, its name in a ruled label between a tomato plant and an olive branch, with two unused ingredients circled in red pencil" src=".github/notebook.png">

</div>

I keep my recipes in [Day One](https://dayoneapp.com), so I can read them on my phone and have them printed as a book. A lot of them are a photo and a title I meant to come back to. Field Recipes is a Windows app that sorts out which ones need work and what they need.

- **New recipes** start as rough notes, typed or pasted. Claude sorts them into place and tidies them: small fixes go in and are shown, a rewording waits for you to take it, and a missing time or amount comes back as a question. Then the recipe goes to Day One with its photo and tags.
- **Unfinished recipes** get finished by interview. Claude asks a few short questions at a time and works your answers in, in your words. A finished one waits in the app until Day One's tool can change an entry safely.
- **Cooking view** fills the window with large text, ticks off ingredients and steps, and scales the amounts from half to three times. The recipe itself never changes, and the screen stays on.
- **The index** sorts by status, date, name or where a recipe is from, filters by tag, and marks what each recipe lacks.
- **Hashtags** say whose recipe it is: mom's, a website's, a book's or yours. Tag one on its page, or go through the untagged ones with the number keys.
- **The check** goes both ways. It circles an ingredient the directions never use, and underlines a food the directions call for that the list lacks.
- **Spelling slips** get a red pencil too. Claude marks the word and what it should be, and leaves the way you write alone.
- **Meant it that way?** Mark a finding as fine and it stays quiet, even after you edit the recipe.
- **Extras stay extras.** List what would be good in the dish under a group called Extras, and none of it counts as forgotten.
- **Point at an ingredient** and the words that use it light up in the directions.
- **Snapshots** keep a copy of every recipe each time something changes. Take your own when you like, and compare any two word by word.
- **A line between this PC and Day One** shows whether they hold the same recipes: whole when they match, dashed when nobody has looked lately, broken when the sync failed.
- **Undo** takes back anything you do in the app, with Ctrl+Z.

The app adds the recipes you send and changes the tags you change, and never the words of an entry that is there. It opens one journal: the one called Recipes, or the one you pick. It syncs when you open it, as `dayone sync` does, which also sends anything another program left waiting. You can turn that off in the settings.

## Set up

You need Windows, [Node](https://nodejs.org) 22.18 or newer, and Day One's command line tool:

```powershell
npm install -g @dayone/cli
dayone setup
dayone sync
```

Then build and install the app:

```powershell
git clone https://github.com/JacobPoteet/FieldRecipes.git
cd FieldRecipes
powershell -ExecutionPolicy Bypass -File tools/install-local.ps1 -Launch
```

The check works by name alone out of the box. For the closer reading, install [Claude Code](https://claude.com/claude-code) and sign in. Without it you can still write recipes, but not have them sorted or tidied. You can check one recipe or all of them. A check sends that recipe's title, ingredients, directions and notes to Claude, on your own subscription, and only when you press a button. The app saves what it finds and asks again only when the recipe changes.

## Try it without Day One

```powershell
npm install
npm run demo
```

Open http://127.0.0.1:5183 for a notebook of sample recipes.

## Where things are

Your recipes stay in Day One. The app keeps your drafts, settings, snapshots, Claude's findings and the ones you marked as fine in `%APPDATA%\FieldRecipes`. Snapshots hold the words of your recipes, not the photos.

When the app, Day One's tool or Claude Code breaks, the app notes it in `faults.json` there. It sends nothing anywhere unless you add `FIELD_RECIPES_REPORT_TOKEN` to a `.env` file in that folder, which is for whoever maintains the app: a GitHub token that may write issues on this repository. An issue holds the type of error, the line of code, the tool's version and a count, and never your recipes.

MIT licensed. Not affiliated with Day One, Automattic or Field Notes.
