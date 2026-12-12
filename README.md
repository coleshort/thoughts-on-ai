# Thoughts on AI

An explorer for public interviews about AI. It runs entirely in the browser: open the page, press **Explore**.

- **Map**: every word people used, as a landscape. Type a term to see the words most tied to it and read the interviews.
- **Analyze**: compare the interviews that mention your terms with those that do not (words, sentiment, answers, measures).
- **Ask**: put a question to a language model you connect; every quote is checked against the interview.
- **Save**: download matching interviews with full transcripts (Excel or CSV).

The site covers the English-language transcripts: 93,372 interviews.

## Run it on your own computer

The page needs a small local web server (opening `index.html` directly does not work).

- On a Mac, double-click `Start local copy.command`. The site opens at <http://127.0.0.1:8765/>. Close the Terminal window to stop.
- Or, in a terminal in this folder: `python3 -m http.server 8765 --bind 127.0.0.1`, then open <http://127.0.0.1:8765/>.

## After editing a file

Run `python3 tools/stamp.py` (the Mac launcher does it for you). It writes one version tag into `index.html` for all
files, so browsers fetch a changed site fresh as a whole and never pair a new file with an old copy of another.

## Files

| Path | What it is |
|---|---|
| `index.html`, `css/`, `js/` | the app: plain HTML, CSS and JavaScript, nothing to build |
| `js/config.js` | where the data lives |
| `data/` | word indexes, sentence tone scores and interview text in small chunks, read by the app |
| `hero.html` | the cover animation |
| `tools/stamp.py` | writes the version tag into `index.html` |

## Source and license of the data

Handa, K., Carter, S., Turman, K., Zhang, M., Hong, J., Larsson, C., et al. (2026). *What Half a Million People Want from AI*.
Anthropic. <https://institute.anthropic.com/your-thoughts-on-ai/>. License: CC BY 4.0. Keep this attribution with the data.

Please do not try to identify or contact participants.

Interactive tool by [Cole Short](https://sites.google.com/view/coleshort/).
