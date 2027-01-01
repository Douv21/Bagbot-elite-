#!/usr/bin/env python3
"""Dessine le GIF d'échec de chaque action (src/assets/echecs). À relancer seulement si src/data/actionFailures.js change.
Il faut : pip install pillow, et les polices Noto Color Emoji et Poppins. Emplacements modifiables par EMOJI_FONT et TEXT_FONT."""
import json, math, os, subprocess
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
EMOJI = ImageFont.truetype(os.environ.get('EMOJI_FONT', '/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf'), 109)
TEXT = os.environ.get('TEXT_FONT', '/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf')
W, H, FRAMES = 400, 225, 26

def emoji(char, size):
    image = Image.new('RGBA', (150, 140), (0, 0, 0, 0))
    ImageDraw.Draw(image).text((75, 70), char, font=EMOJI, embedded_color=True, anchor='mm')
    image = image.crop(image.getbbox())
    ratio = size / max(image.size)
    return image.resize((max(1, round(image.width * ratio)), max(1, round(image.height * ratio))), Image.LANCZOS)

def text(content, size, fill, stroke=0):
    font = ImageFont.truetype(TEXT, size)
    box = font.getbbox(content, stroke_width=stroke)
    image = Image.new('RGBA', (box[2] - box[0] + 8, box[3] - box[1] + 8), (0, 0, 0, 0))
    ImageDraw.Draw(image).text((4 - box[0], 4 - box[1]), content, font=font, fill=fill, stroke_width=stroke, stroke_fill='#2a0713')
    return image

def put(frame, image, x, y, angle=0, scale=1):
    if scale != 1: image = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.BILINEAR)
    if angle: image = image.rotate(angle, expand=True, resample=Image.BICUBIC)
    frame.paste(image, (round(x - image.width / 2), round(y - image.height / 2)), image)

def background():
    image = Image.new('RGB', (W, H))
    draw = ImageDraw.Draw(image)
    for y in range(0, H, 9):  # bandes franches : dégradé léger à compresser
        k = y / H
        draw.rectangle((0, y, W, y + 9), fill=(round(74 - 40 * k), round(16 - 6 * k), round(40 - 14 * k)))
    return image

def draw(name, first, second, caption, variant):
    base, a, b = background(), emoji(first, 92), emoji(second, 92)
    stamp, label = text('RATÉ !', 40, '#ff5c6c', 3), text(caption, 24, '#ffffff', 2)
    if label.width > W - 30: label = label.resize((W - 30, round(label.height * (W - 30) / label.width)), Image.LANCZOS)
    frames = []
    for i in range(FRAMES):
        frame = base.copy()
        if i < 9:  # élan
            k = i / 8
            put(frame, a, 70 + 130 * k, 92 - 26 * abs(math.sin(k * math.pi * 2)), 8 * math.sin(k * 9))
        elif i < 15:  # l'action tourne mal, de trois façons
            k = (i - 8) / 6
            if variant == 0: put(frame, a, 200, 92 + 190 * k * k, -160 * k)
            elif variant == 1: put(frame, a, 200 + 230 * k, 92 - 60 * k, -300 * k)
            else: put(frame, a, 200, 92, 0, max(.05, 1 - k))
            if k > .5: put(frame, b, 200, 88, 0, k)
        else:
            k = i - 15
            put(frame, b, 200 + (6 if k % 2 else -6) * max(0, 1 - k / 6), 78, 5 * math.sin(k))
            put(frame, label, W / 2, 196)
            if k >= 2: put(frame, stamp, 306, 42, 12, 1.6 if k == 2 else 1)
        frames.append(frame)
    palette = frames[-1].copy(); palette.paste(frames[4].crop((0, 0, W, 140)).resize((W, 70)), (0, 120))
    palette = palette.quantize(64, method=Image.Quantize.MEDIANCUT)
    frames = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
    frames[0].save(os.path.join(ROOT, 'src/assets/echecs', f'{name}.gif'), save_all=True, append_images=frames[1:], duration=[70] * (FRAMES - 1) + [1400], loop=0, optimize=True)

data = json.loads(subprocess.check_output(['node', '-p', 'JSON.stringify(require("./src/data/actionFailures").FAILURES)'], cwd=ROOT))
for n, (name, (first, second, caption, _)) in enumerate(data.items()): draw(name, first, second, caption, n % 3)
print(len(data), 'GIF')
