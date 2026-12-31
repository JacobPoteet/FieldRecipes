<div align="center">

# Field Recipes

**Finds the half-written recipes in your Day One journal, and the ingredients you forgot to use.**

<img alt="An open field notebook. The kraft cover lists recipes by what they still need. The graph paper page shows a tomato soup recipe with two unused ingredients circled in red pencil" src=".github/notebook.png">

</div>

I keep my recipes in [Day One](https://dayoneapp.com), so I can read them on my phone and have them printed as a book. A lot of them are a photo and a title I meant to come back to. Field Recipes is a Windows app that sorts out which ones need work and what they need.

- **The index** files each recipe under what it lacks: nothing written yet, half written, needs a photo, or complete.
- **The check** goes both ways. It circles an ingredient the directions never use, and underlines a food the directions call for that the list lacks.
- **Point at an ingredient** and the words that use it light up in the directions.

This version only reads. It never changes an entry, and it opens one journal: the one called Recipes, or the one you pick.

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

The check works by name alone out of the box. For the closer reading, install [Claude Code](https://claude.com/claude-code) and sign in. Each check sends that recipe's title, ingredients and directions to Claude, on your own subscription, when you press the button.

## Try it without Day One

```powershell
npm install
npm run demo
```

Open http://127.0.0.1:5183 for a notebook of sample recipes.

## Where things are

Your recipes stay in Day One. The app keeps your choice of journal and Claude's findings in `%APPDATA%\FieldRecipes`.

MIT licensed. Not affiliated with Day One, Automattic or Field Notes.
