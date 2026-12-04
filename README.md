# EMOJIFY – Image to Emoji Art Generator

Flask + Pillow + NumPy. No API keys, no paid services, uploads are processed in memory and never stored.

## Run
    python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    python app.py        # http://127.0.0.1:5000

A colour emoji font is bundled at `fonts/NotoColorEmoji.ttf`. To use another, set `EMOJI_FONT=/path/to/font`.

## Structure
    app.py        Flask routes, validation, security headers
    engine.py     Emoji atlas, 2x2-quadrant colour matching, mosaic rendering
    templates/    index.html
    static/       style.css, app.js
    fonts/        NotoColorEmoji.ttf

## How it matches
Each emoji is rendered once and described by the mean colour of its four quadrants (12 values) on the chosen background.
The photo is split into a grid; each cell's four quadrant colours are matched to the nearest emoji, so edges, eyes and mouths keep their shape.
More density means more detail (up to 140 per row, output capped at 4096 px).
