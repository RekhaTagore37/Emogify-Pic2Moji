"""EMOJIFY - Flask server. Images are processed in memory and never written to disk."""
import io
from flask import Flask, jsonify, render_template, request, send_file
from PIL import Image, UnidentifiedImageError
import engine

Image.MAX_IMAGE_PIXELS = 40_000_000
ALLOWED = {"JPEG", "PNG", "WEBP"}
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 12 * 1024 * 1024


def err(msg, code=400):
    return jsonify(error=msg), code


@app.errorhandler(413)
def too_big(_):
    return err("File is larger than 12 MB. Choose a smaller image.", 413)


@app.after_request
def headers(r):
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["Referrer-Policy"] = "no-referrer"
    return r


@app.get("/")
def index():
    return render_template("index.html", collections=engine.COLLECTIONS)


@app.post("/api/convert")
def convert():
    f = request.files.get("image")
    if not f or not f.filename:
        return err("No image received. Drop or choose a file.")
    try:
        cols = int(request.form.get("density", 60))
    except ValueError:
        return err("Density must be a number.")
    collection = request.form.get("collection", "all")
    if collection not in engine.COLLECTIONS:
        return err("Unknown emoji collection.")
    data = f.read()
    try:
        with Image.open(io.BytesIO(data)) as probe:
            if probe.format not in ALLOWED:
                return err("Unsupported format. Use JPG, PNG or WEBP.")
            probe.load()
            img = engine.prepare(probe)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        return err("This file isn't a readable JPG, PNG or WEBP image.")
    try:
        out, meta = engine.build(img, cols, collection, request.form.get("bg", "#0a0818"),
                                 request.form.get("boost", "1") == "1")
    except engine.FontMissing as e:
        return err(str(e), 500)
    buf = io.BytesIO()
    out.save(buf, "PNG", optimize=False)
    buf.seek(0)
    resp = send_file(buf, mimetype="image/png")
    resp.headers["X-Emojify-Meta"] = f'{meta["cols"]}x{meta["rows"]}|{meta["emojis"]}|{meta["unique"]}|{out.width}x{out.height}'
    resp.headers["Access-Control-Expose-Headers"] = "X-Emojify-Meta"
    return resp


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
